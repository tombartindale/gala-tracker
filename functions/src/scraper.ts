import { fetchPage } from './http'
import { htmParser } from './parsers/htm'
import { lenexParser } from './parsers/lenex'
import type { GalaFormat, GalaParser, SwimData } from './types'

export * from './types'

// Order matters: the first parser whose detect() matches wins; htm is the fallback.
const PARSERS: GalaParser[] = [lenexParser, htmParser]

async function chooseParser(baseUrl: string, format?: GalaFormat): Promise<GalaParser> {
  if (format) {
    const p = PARSERS.find(p => p.format === format)
    if (!p) throw new Error(`Unknown gala format "${format}"`)
    return p
  }
  const index = (await fetchPage(baseUrl)) || ''
  return PARSERS.find(p => p.detect(index)) || htmParser
}

export interface ScrapeCounts {
  events: number; sessions: number; result_events: number; results: number
  start_list_events: number; start_entries: number
}

export interface PollResult extends SwimData {
  /** Format actually used for this scrape */
  format: GalaFormat
  /** Counts from this scrape only (not including data carried over from earlier scrapes) */
  counts: ScrapeCounts
}

export async function pollAll(currentData: Partial<SwimData>, baseUrl: string, format?: GalaFormat): Promise<PollResult> {
  const parser = await chooseParser(baseUrl, format)
  console.log(`Scraping ${baseUrl} as ${parser.format}`)
  const parsed = await parser.scrape(baseUrl, currentData)
  // Treat an empty scrape as a failure so it shows in scrape_status and doesn't wipe stored events
  if (!Object.keys(parsed.events).length) throw new Error(`No events found at ${baseUrl} (${parser.format} format)`)

  const flatLen = (m: Record<string, unknown[]>) => Object.values(m).reduce((n, v) => n + v.length, 0)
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
    all_results: { ...(currentData.all_results || {}), ...parsed.results },
    start_lists: { ...(currentData.start_lists || {}), ...parsed.startLists },
  }
}
