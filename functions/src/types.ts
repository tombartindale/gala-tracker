export interface SwimResult {
  event_id: string; event_name: string; age_group: string; place: string
  name: string; age: string; club: string; time: string; wa_points: string
  split_50: string; timestamp: string
  /** Swimmer's registration number (LENEX `license`), stable across meets. LENEX only. */
  swimmer_id?: string
  /** Club code, e.g. "SUNE". LENEX only. */
  club_code?: string
  /** Cumulative time at every 50m including the finish, when every split is known. LENEX only. */
  splits?: string[]
}

export interface StartListEntry {
  event_id: string; event_name: string; heat: string; lane: string
  name: string; age: string; club: string; seed_time: string; timestamp: string
  swimmer_id?: string
  club_code?: string
}

export interface Session {
  session_number: number; date: string; start_time: string; events: string[]
}

export interface SwimData {
  last_updated: string; events: Record<string, string>
  sessions: Session[]; all_results: Record<string, SwimResult[]>
  start_lists: Record<string, StartListEntry[]>; title: string
}

/** What a parser returns from a single scrape. Only events it found data for need to be present. */
export interface ParsedGala {
  title: string
  events: Record<string, string>
  sessions: Session[]
  results: Record<string, SwimResult[]>
  startLists: Record<string, StartListEntry[]>
}

/**
 * A results-site format. Each parser turns one site format into the normalised
 * shape the app consumes (names "First LAST", times "m:ss.hh", DQ/DNA markers in `time`).
 */
export interface GalaParser {
  format: GalaFormat
  /** Return true if the gala's index page looks like this format. */
  detect(indexHtml: string): boolean
  /** Scrape the gala. `current` is the previously stored data, for parsers that need it. */
  scrape(baseUrl: string, current: Partial<SwimData>): Promise<ParsedGala>
}

export type GalaFormat = 'htm' | 'lenex'
