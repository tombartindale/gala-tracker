"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pollSwimResultsHttp = exports.ensureSwimmerHistory = exports.scrapeGalaNow = exports.pollSwimResults = void 0;
const scheduler_1 = require("firebase-functions/v2/scheduler");
const https_1 = require("firebase-functions/v2/https");
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
const scraper_1 = require("./scraper");
const history_1 = require("./history");
(0, app_1.initializeApp)();
const db = (0, firestore_1.getFirestore)();
// Returns today's date as dd/mm/yyyy in Europe/London time
function todayLondon() {
    return new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London" });
}
async function loadGalas() {
    const configSnap = await db.doc("config/scraper").get();
    if (!configSnap.exists)
        throw new Error("No config/scraper document found");
    return (configSnap.data()?.galas ?? []);
}
async function scrapeGala(gala) {
    const { gala_id, base_url, format } = gala;
    const [meta, results, startLists] = await Promise.all([
        db.doc(`galas/${gala_id}`).get(),
        db.collection(`galas/${gala_id}/results`).get(),
        db.collection(`galas/${gala_id}/start_lists`).get(),
    ]);
    const all_results = {};
    const start_lists = {};
    results.forEach((d) => {
        all_results[d.id] = d.data().data;
    });
    startLists.forEach((d) => {
        start_lists[d.id] = d.data().data;
    });
    const current = meta.exists
        ? { ...meta.data(), all_results, start_lists }
        : {};
    const updated = await (0, scraper_1.pollAll)(current, base_url, format);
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
    console.log(`Polled ${Object.keys(updated.all_results).length} events → galas/${gala_id}`);
    // Starred swimmers' history; a failure here must not fail the scrape
    try {
        const title = updated.title || meta.data()?.title || gala_id;
        const written = await (0, history_1.updateHistoryForGala)(db, gala_id, title, updated.all_results, updated.start_lists);
        const pruned = await (0, history_1.pruneHistories)(db);
        if (written || pruned)
            console.log(`Swimmer history: ${written} updated, ${pruned} pruned`);
    }
    catch (e) {
        console.error("Swimmer history update failed", e);
    }
    return { format: updated.format, counts: updated.counts };
}
/** Scrape one gala and record the outcome in scrape_status/{gala_id}. */
async function pollGala(gala, trigger) {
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
    }
    catch (e) {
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
    const results = await Promise.allSettled(active.map((g) => pollGala(g, "schedule")));
    const summary = active.map((g, i) => {
        const r = results[i];
        if (r.status === "fulfilled")
            return { gala: g.gala_id, events: r.value.result_events };
        console.error(`Failed to poll galas/${g.gala_id}:`, r.reason);
        return { gala: g.gala_id, error: String(r.reason) };
    });
    console.log(`Poll complete for ${today}:`, JSON.stringify(summary));
    return { date: today, galas: summary };
}
async function isAdminEmail(email) {
    if (!email)
        return false;
    const snap = await db.doc("config/admins").get();
    const emails = snap.data()?.emails ?? [];
    return emails.map((e) => e.toLowerCase()).includes(email.toLowerCase());
}
// Production: runs on schedule
exports.pollSwimResults = (0, scheduler_1.onSchedule)({ schedule: "every 5 minutes", timeZone: "Europe/London", region: "europe-west2" }, async () => {
    await runPoll();
});
// Admin panel: scrape a single gala immediately, regardless of race_dates
exports.scrapeGalaNow = (0, https_1.onCall)({ region: "europe-west2", timeoutSeconds: 300 }, async (request) => {
    const token = request.auth?.token;
    if (!token)
        throw new https_1.HttpsError("unauthenticated", "Sign in required");
    if (!token.email_verified || !(await isAdminEmail(token.email))) {
        throw new https_1.HttpsError("permission-denied", "Admins only");
    }
    const galaId = request.data?.gala_id;
    if (typeof galaId !== "string" || !galaId) {
        throw new https_1.HttpsError("invalid-argument", "gala_id is required");
    }
    const gala = (await loadGalas()).find((g) => g.gala_id === galaId);
    if (!gala)
        throw new https_1.HttpsError("not-found", `No gala "${galaId}" in config/scraper`);
    try {
        return await pollGala(gala, "manual");
    }
    catch (e) {
        throw new https_1.HttpsError("internal", String(e?.message ?? e));
    }
});
// App: build a starred swimmer's history from every gala the first time it's opened.
// Only for swimmers the caller follows; after that, each scrape keeps it up to date.
exports.ensureSwimmerHistory = (0, https_1.onCall)({ region: "europe-west2", timeoutSeconds: 120 }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid)
        throw new https_1.HttpsError("unauthenticated", "Sign in required");
    const key = request.data?.key;
    if (typeof key !== "string" || !key.trim() || key.includes("/")) {
        throw new https_1.HttpsError("invalid-argument", "key is required");
    }
    const swimmers = (await db.doc(`users/${uid}`).get()).get("swimmers");
    if (!Array.isArray(swimmers) || !swimmers.includes(key)) {
        throw new https_1.HttpsError("permission-denied", "Star this swimmer first");
    }
    const ref = db.collection(history_1.HISTORY).doc(key);
    if (!(await ref.get()).exists)
        await (0, history_1.buildHistories)(db, [key]);
    return { ok: true };
});
// Dev: callable via HTTP so the emulator can trigger it without Pub/Sub
exports.pollSwimResultsHttp = (0, https_1.onRequest)(async (_req, res) => {
    try {
        const result = await runPoll();
        res.json({ ok: true, ...result });
    }
    catch (e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});
//# sourceMappingURL=index.js.map