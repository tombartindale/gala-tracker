"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pollAll = pollAll;
const http_1 = require("./http");
const htm_1 = require("./parsers/htm");
const lenex_1 = require("./parsers/lenex");
__exportStar(require("./types"), exports);
// Order matters: the first parser whose detect() matches wins; htm is the fallback.
const PARSERS = [lenex_1.lenexParser, htm_1.htmParser];
async function chooseParser(baseUrl, format) {
    if (format) {
        const p = PARSERS.find(p => p.format === format);
        if (!p)
            throw new Error(`Unknown gala format "${format}"`);
        return p;
    }
    const index = (await (0, http_1.fetchPage)(baseUrl)) || '';
    return PARSERS.find(p => p.detect(index)) || htm_1.htmParser;
}
/**
 * Results carry `timestamp` = when we first saw that event's results. Re-scrapes would otherwise
 * restamp them every poll, and the app uses this time to judge how far racing has progressed.
 */
function keepFirstSeen(fresh, previous) {
    const out = {};
    for (const [id, results] of Object.entries(fresh)) {
        const prevStamps = (previous?.[id] ?? []).map(r => r.timestamp).filter(Boolean).sort();
        out[id] = prevStamps.length ? results.map(r => ({ ...r, timestamp: prevStamps[0] })) : results;
    }
    return out;
}
async function pollAll(currentData, baseUrl, format) {
    const parser = await chooseParser(baseUrl, format);
    console.log(`Scraping ${baseUrl} as ${parser.format}`);
    const parsed = await parser.scrape(baseUrl, currentData);
    // Treat an empty scrape as a failure so it shows in scrape_status and doesn't wipe stored events
    if (!Object.keys(parsed.events).length)
        throw new Error(`No events found at ${baseUrl} (${parser.format} format)`);
    const flatLen = (m) => Object.values(m).reduce((n, v) => n + v.length, 0);
    return {
        format: parser.format,
        counts: {
            events: Object.keys(parsed.events).length,
            sessions: parsed.sessions.length,
            result_events: Object.keys(parsed.results).length,
            results: flatLen(parsed.results),
            start_list_events: Object.keys(parsed.startLists).length,
            start_entries: flatLen(parsed.startLists),
        },
        last_updated: new Date().toISOString(),
        events: parsed.events, sessions: parsed.sessions, title: parsed.title,
        // Keep previously scraped data for events the site no longer (or doesn't yet) publish
        all_results: { ...(currentData.all_results || {}), ...keepFirstSeen(parsed.results, currentData.all_results) },
        start_lists: { ...(currentData.start_lists || {}), ...parsed.startLists },
    };
}
//# sourceMappingURL=scraper.js.map