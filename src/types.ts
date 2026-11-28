export interface SwimResult {
  event_id: string; event_name: string; age_group: string; place: string
  name: string; age: string; club: string; time: string; wa_points: string
  split_50: string; timestamp: string
  /** Swimmer's registration number, stable across meets. LENEX galas only. */
  swimmer_id?: string
  /** Club code, e.g. "SUNE". LENEX galas only. */
  club_code?: string
  /** Cumulative time at every 50m including the finish. LENEX galas only. */
  splits?: string[]
}

export interface StartListEntry {
  event_id: string; event_name: string; heat: string; lane: string
  name: string; age: string; club: string; seed_time: string; timestamp: string
  swimmer_id?: string
  club_code?: string
}

export interface SwimmerData {
  displayName: string; club: string; age: string
  results: SwimResult[]; startLists: StartListEntry[]
  isRelay: boolean
}

export interface HeatScheduleItem {
  eventId: string; heat: string; eventName: string
  isComplete: boolean; estimatedTime: number; heatDuration: number
  estimatedStart: Date | null
  sessionStart: Date | null
}
