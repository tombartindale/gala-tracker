// Swimmer history for starred (followed) swimmers only.
//
// swimmer_history/{followKey} holds that swimmer's raw rows from each gala:
//   { galas: { [galaId]: { title, results: HistRow[], entries: HistEntry[] } }, updated_at }
// The doc ID is the follow key exactly as stored in users/{uid}.swimmers (upper-cased name),
// so Firestore rules can check the reader follows that swimmer. All analysis happens in the app.
import { FieldPath, FieldValue, type Firestore } from "firebase-admin/firestore";
import type { StartListEntry, SwimResult } from "./types";

export interface HistRow {
  event_id: string; event_name: string; name: string; age: string; club: string
  time: string; place: string; split_50: string
  swimmer_id?: string; club_code?: string; splits?: string[]
}
export interface HistEntry {
  event_id: string; event_name: string; name: string; club: string; seed_time: string
  swimmer_id?: string; club_code?: string
}

/** LENEX-only fields, copied only when present (Firestore rejects undefined). */
const ids = (r: { swimmer_id?: string; club_code?: string }) => ({
  ...(r.swimmer_id ? { swimmer_id: r.swimmer_id } : {}),
  ...(r.club_code ? { club_code: r.club_code } : {}),
});
export interface GalaSlice { title: string; results: HistRow[]; entries: HistEntry[] }

export const HISTORY = "swimmer_history";

/** Same as nameKey in the app's src/matching.ts: keep the two in sync. */
export function nameKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").trim().toUpperCase();
}

/** Every follow key across all users. */
export async function followedKeys(db: Firestore): Promise<Set<string>> {
  const snap = await db.collection("users").select("swimmers").get();
  const keys = new Set<string>();
  snap.forEach((d) => {
    const s = d.get("swimmers");
    if (Array.isArray(s)) for (const k of s) if (typeof k === "string" && k.trim() && !k.includes("/")) keys.add(k);
  });
  return keys;
}

/** One swimmer's rows from one gala, or null if they didn't swim or enter. */
export function sliceFor(
  key: string, title: string,
  results: Record<string, SwimResult[]>, startLists: Record<string, StartListEntry[]>,
): GalaSlice | null {
  const k = nameKey(key);
  const rows: HistRow[] = [];
  for (const list of Object.values(results)) for (const r of list) {
    if (nameKey(r.name) !== k) continue;
    rows.push({
      event_id: r.event_id, event_name: r.event_name, name: r.name, age: r.age ?? "", club: r.club ?? "",
      time: r.time ?? "", place: r.place ?? "", split_50: r.split_50 ?? "",
      ...ids(r), ...(r.splits?.length ? { splits: r.splits } : {}),
    });
  }
  const entries: HistEntry[] = [];
  for (const list of Object.values(startLists)) for (const e of list) {
    if (nameKey(e.name) !== k) continue;
    entries.push({ event_id: e.event_id, event_name: e.event_name, name: e.name, club: e.club ?? "", seed_time: e.seed_time ?? "", ...ids(e) });
  }
  return rows.length || entries.length ? { title, results: rows, entries } : null;
}

/**
 * After a scrape: refresh this gala's slice in every followed swimmer's history.
 * Only writes docs whose slice changed (the scraper runs every 5 minutes on race days).
 */
export async function updateHistoryForGala(
  db: Firestore, galaId: string, title: string,
  results: Record<string, SwimResult[]>, startLists: Record<string, StartListEntry[]>,
): Promise<number> {
  const keys = [...(await followedKeys(db))];
  if (!keys.length) return 0;
  const refs = keys.map((k) => db.collection(HISTORY).doc(k));
  const existing = await db.getAll(...refs);
  const batch = db.batch();
  let writes = 0;
  existing.forEach((snap, i) => {
    const slice = sliceFor(keys[i], title, results, startLists);
    const before = snap.exists ? snap.get(new FieldPath("galas", galaId)) : undefined;
    // Not built yet: the app asks for a full build (ensureSwimmerHistory) when it's first opened
    if (!snap.exists) return;
    if (JSON.stringify(before ?? null) === JSON.stringify(slice)) return;
    batch.update(refs[i], new FieldPath("galas", galaId), slice ?? FieldValue.delete(), "updated_at", FieldValue.serverTimestamp());
    writes++;
  });
  if (writes) await batch.commit();
  return writes;
}

interface GalaConfigLite { gala_id: string }

/** Build history docs from every configured gala, for the given follow keys. */
export async function buildHistories(db: Firestore, keys: string[]): Promise<void> {
  if (!keys.length) return;
  const galas: GalaConfigLite[] = (await db.doc("config/scraper").get()).get("galas") ?? [];
  const out = new Map<string, Record<string, GalaSlice>>(keys.map((k) => [k, {}]));
  for (const g of galas) {
    const [meta, res, starts] = await Promise.all([
      db.doc(`galas/${g.gala_id}`).get(),
      db.collection(`galas/${g.gala_id}/results`).get(),
      db.collection(`galas/${g.gala_id}/start_lists`).get(),
    ]);
    const results: Record<string, SwimResult[]> = {};
    const startLists: Record<string, StartListEntry[]> = {};
    res.forEach((d) => { results[d.id] = d.get("data") ?? []; });
    starts.forEach((d) => { startLists[d.id] = d.get("data") ?? []; });
    const title = meta.get("title") || "";
    for (const k of keys) {
      const slice = sliceFor(k, title, results, startLists);
      if (slice) out.get(k)![g.gala_id] = slice;
    }
  }
  const batch = db.batch();
  for (const [k, slices] of out) {
    batch.set(db.collection(HISTORY).doc(k), { galas: slices, updated_at: FieldValue.serverTimestamp() });
  }
  await batch.commit();
}

/** Delete history for swimmers nobody follows any more. */
export async function pruneHistories(db: Firestore): Promise<number> {
  const keys = await followedKeys(db);
  const docs = await db.collection(HISTORY).listDocuments();
  const stale = docs.filter((d) => !keys.has(d.id));
  if (!stale.length) return 0;
  const batch = db.batch();
  stale.forEach((d) => batch.delete(d));
  await batch.commit();
  return stale.length;
}
