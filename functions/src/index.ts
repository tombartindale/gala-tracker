import { onSchedule } from "firebase-functions/v2/scheduler";
import { onRequest, onCall, HttpsError } from "firebase-functions/v2/https";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { pollAll, GalaFormat, ScrapeCounts } from "./scraper";
import { HISTORY, buildHistories, pruneHistories, updateHistoryForGala } from "./history";

initializeApp();
const db = getFirestore();

interface GalaConfig {
  gala_id: string;
  base_url: string;
  // dd/mm/yyyy strings matching the date format on the results pages
  race_dates: string[];
  // Optional: force a results-site format instead of auto-detecting
  format?: GalaFormat;
  skip_warmup?: boolean;
  warmup_mins?: number;
  // Seconds added to each heat's slowest swim for changeover, used by the app's heat ETAs
  heat_overhead_secs?: number;
  // Pool length, used by swimmer history in the app; absent = short course
  course?: "LC";
}

type Trigger = "schedule" | "manual";

// Returns today's date as dd/mm/yyyy in Europe/London time
function todayLondon(): string {
  return new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London" });
}

async function loadGalas(): Promise<GalaConfig[]> {
  const configSnap = await db.doc("config/scraper").get();
  if (!configSnap.exists) throw new Error("No config/scraper document found");
  return (configSnap.data()?.galas ?? []) as GalaConfig[];
}

async function scrapeGala(gala: GalaConfig) {
  const { gala_id, base_url, format } = gala;
  const [meta, results, startLists] = await Promise.all([
    db.doc(`galas/${gala_id}`).get(),
    db.collection(`galas/${gala_id}/results`).get(),
    db.collection(`galas/${gala_id}/start_lists`).get(),
  ]);

  const all_results: Record<string, any[]> = {};
  const start_lists: Record<string, any[]> = {};
  results.forEach((d) => {
    all_results[d.id] = d.data().data;
  });
  startLists.forEach((d) => {
    start_lists[d.id] = d.data().data;
  });

  const current = meta.exists
    ? { ...meta.data(), all_results, start_lists }
    : {};

  const updated = await pollAll(current, base_url, format);

  const batch = db.batch();
  batch.set(db.doc(`galas/${gala_id}`), {
    last_updated: updated.last_updated,
    events: updated.events,
    sessions: updated.sessions,
    title: updated.title || meta.data()?.title || gala_id,
  });
  for (const [id, v] of Object.entries(updated.all_results)) {
    batch.set(db.collection(`galas/${gala_id}/results`).doc(id), { data: v });
  }
  for (const [id, v] of Object.entries(updated.start_lists)) {
    batch.set(db.collection(`galas/${gala_id}/start_lists`).doc(id), {
      data: v,
    });
  }
  await batch.commit();

  console.log(
    `Polled ${Object.keys(updated.all_results).length} events → galas/${gala_id}`,
  );

  // Starred swimmers' history; a failure here must not fail the scrape
  try {
    const title = updated.title || meta.data()?.title || gala_id;
    const written = await updateHistoryForGala(db, gala_id, title, updated.all_results, updated.start_lists);
    const pruned = await pruneHistories(db);
    if (written || pruned) console.log(`Swimmer history: ${written} updated, ${pruned} pruned`);
  } catch (e) {
    console.error("Swimmer history update failed", e);
  }
  return { format: updated.format, counts: updated.counts };
}

/** Scrape one gala and record the outcome in scrape_status/{gala_id}. */
async function pollGala(gala: GalaConfig, trigger: Trigger): Promise<ScrapeCounts> {
  const statusRef = db.doc(`scrape_status/${gala.gala_id}`);
  const started = Date.now();
  const last_attempt = new Date(started).toISOString();
  try {
    const { format, counts } = await scrapeGala(gala);
    await statusRef.set({
      last_attempt, last_success: last_attempt, ok: true, error: null,
      format, counts, trigger, duration_ms: Date.now() - started,
    });
    return counts;
  } catch (e: any) {
    // merge: keep last_success / counts from the last good run
    await statusRef.set({
      last_attempt, ok: false, error: String(e?.message ?? e),
      trigger, duration_ms: Date.now() - started,
    }, { merge: true });
    throw e;
  }
}

async function runPoll() {
  const galas = await loadGalas();
  const today = todayLondon();
  const active = galas.filter((g) => g.race_dates.includes(today));

  if (!active.length) {
    console.log(`No galas scheduled for today (${today})`);
    return { skipped: true, date: today };
  }

  const results = await Promise.allSettled(
    active.map((g) => pollGala(g, "schedule")),
  );

  const summary = active.map((g, i) => {
    const r = results[i];
    if (r.status === "fulfilled") return { gala: g.gala_id, events: r.value.result_events };
    console.error(`Failed to poll galas/${g.gala_id}:`, r.reason);
    return { gala: g.gala_id, error: String(r.reason) };
  });

  console.log(`Poll complete for ${today}:`, JSON.stringify(summary));
  return { date: today, galas: summary };
}

async function isAdminEmail(email: string | undefined): Promise<boolean> {
  if (!email) return false;
  const snap = await db.doc("config/admins").get();
  const emails: string[] = snap.data()?.emails ?? [];
  return emails.map((e) => e.toLowerCase()).includes(email.toLowerCase());
}

// Production: runs on schedule
export const pollSwimResults = onSchedule(
  { schedule: "every 5 minutes", timeZone: "Europe/London", region: "europe-west2" },
  async () => {
    await runPoll();
  },
);

// Admin panel: scrape a single gala immediately, regardless of race_dates
export const scrapeGalaNow = onCall(
  { region: "europe-west2", timeoutSeconds: 300 },
  async (request) => {
    const token = request.auth?.token;
    if (!token) throw new HttpsError("unauthenticated", "Sign in required");
    if (!token.email_verified || !(await isAdminEmail(token.email))) {
      throw new HttpsError("permission-denied", "Admins only");
    }
    const galaId = request.data?.gala_id;
    if (typeof galaId !== "string" || !galaId) {
      throw new HttpsError("invalid-argument", "gala_id is required");
    }
    const gala = (await loadGalas()).find((g) => g.gala_id === galaId);
    if (!gala) throw new HttpsError("not-found", `No gala "${galaId}" in config/scraper`);
    try {
      return await pollGala(gala, "manual");
    } catch (e: any) {
      throw new HttpsError("internal", String(e?.message ?? e));
    }
  },
);

// App: build a starred swimmer's history from every gala the first time it's opened.
// Only for swimmers the caller follows; after that, each scrape keeps it up to date.
export const ensureSwimmerHistory = onCall(
  { region: "europe-west2", timeoutSeconds: 120 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in required");
    const key = request.data?.key;
    if (typeof key !== "string" || !key.trim() || key.includes("/")) {
      throw new HttpsError("invalid-argument", "key is required");
    }
    const swimmers: unknown = (await db.doc(`users/${uid}`).get()).get("swimmers");
    if (!Array.isArray(swimmers) || !swimmers.includes(key)) {
      throw new HttpsError("permission-denied", "Star this swimmer first");
    }
    const ref = db.collection(HISTORY).doc(key);
    if (!(await ref.get()).exists) await buildHistories(db, [key]);
    return { ok: true };
  },
);

// Dev: callable via HTTP so the emulator can trigger it without Pub/Sub
export const pollSwimResultsHttp = onRequest(async (_req, res) => {
  try {
    const result = await runPoll();
    res.json({ ok: true, ...result });
  } catch (e: any) {
    res.status(500).json({ ok: false, error: e.message });
  }
});
