"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HEADERS = void 0;
exports.sleep = sleep;
exports.fetchPage = fetchPage;
exports.HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
/**
 * Fetch a page as text, retrying transient failures. A 404 is not retried (the file
 * simply isn't published yet). `encoding` lets callers decode non-UTF-8 pages.
 */
async function fetchPage(url, encoding = 'utf8') {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const res = await fetch(url, { headers: exports.HEADERS, signal: AbortSignal.timeout(10000) });
            if (res.status === 404)
                return null;
            if (!res.ok)
                throw new Error(`HTTP ${res.status}`);
            return Buffer.from(await res.arrayBuffer()).toString(encoding);
        }
        catch (e) {
            console.log(`Attempt ${attempt + 1} failed for ${url}: ${e.message}`);
            if (attempt < 2)
                await sleep(2000);
        }
    }
    return null;
}
//# sourceMappingURL=http.js.map