export const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
}

export function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

/**
 * Fetch a page as text, retrying transient failures. A 404 is not retried (the file
 * simply isn't published yet). `encoding` lets callers decode non-UTF-8 pages.
 */
export async function fetchPage(url: string, encoding: BufferEncoding = 'utf8'): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10000) })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return Buffer.from(await res.arrayBuffer()).toString(encoding)
    } catch (e: any) {
      console.log(`Attempt ${attempt + 1} failed for ${url}: ${e.message}`)
      if (attempt < 2) await sleep(2000)
    }
  }
  return null
}
