// Fuzzy matching of club and swimmer names across galas.
// Results sites spell clubs differently ("Darlington", "Darlington SC", "Darlington ASC",
// "Northall'ton"), and there is no swimmer ID, so swimmers are matched on name + club.

/** Upper-case name with accents stripped and whitespace collapsed. Same shape as the follow keys in usePrefs. */
export function nameKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toUpperCase()
}

const SUFFIXES = /\s+(amateur swimming club|swimming club|swim club|swim team|swimming|asc|sc)$/

/** Lower-case club name without punctuation or club-type suffixes. An apostrophe marks an abbreviation and is kept. */
export function clubBase(raw: string): string {
  let s = raw.toLowerCase().replace(/&/g, ' and ').replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()
  // "Tynemouth A.S.C." → "tynemouth a s c" → strip spaced-out initials too
  s = s.replace(/\s+a s c$/, '').replace(/\s+s c$/, '')
  // suffixes cut off by narrow results columns: "… Swim Tea", "… Swimming Clu"
  s = s.replace(/\s+swim(ming)?\s+(te?a?m?|cl?u?b?)$/, '')
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(SUFFIXES, '') }
  return s || raw.toLowerCase().trim()
}

// Common short forms inside club names
const EXPAND: Record<string, string[]> = { co: ['city', 'of'], st: ['saint'] }

/** "co sund'land" abbreviates "city of sunderland"; "derwent and gate" abbreviates "derwentside and gateshead". */
function abbreviates(short: string, long: string): boolean {
  const sw = short.split(' ').flatMap(w => EXPAND[w] ?? [w])
  const lw = long.split(' ')
  if (sw.length > lw.length || sw.join(' ') === long) return false
  if (sw[0].replace(/'/g, '').length < 3) return false
  return sw.every((w, i) => {
    if (w.includes("'")) {
      const [pre, post] = w.split("'")
      return lw[i].length > pre.length + post.length && lw[i].startsWith(pre) && lw[i].endsWith(post)
    }
    return lw[i].startsWith(w)
  })
}

export type ClubAliases = Record<string, string>

export interface ClubResolver {
  /** Stable key shared by every spelling of the same club. */
  key(raw: string): string
  /** The fullest spelling seen for that club. */
  display(raw: string): string
}

/**
 * Build a resolver from every club spelling seen. Order of precedence:
 * 1. admin aliases (config/club_aliases: variant → canonical name)
 * 2. club codes (LENEX galas): every name seen with the same code is one club
 * 3. same base name after stripping suffixes/punctuation
 * 4. abbreviations of exactly one longer name: "northall'ton", "south tyne", "co sund'land", "derwent and gate"
 */
export function makeClubResolver(
  names: Iterable<string>, aliases: ClubAliases = {},
  /** [club code, club name] pairs from LENEX galas */
  codes: Iterable<[string, string]> = [],
): ClubResolver {
  const aliasByBase = new Map<string, string>()
  for (const [variant, canonical] of Object.entries(aliases)) {
    if (variant.trim() && canonical.trim()) aliasByBase.set(clubBase(variant), canonical.trim())
  }
  // names sharing a code become aliases of the fullest name with that code, unless an admin alias says otherwise
  const byCode = new Map<string, Set<string>>()
  for (const [code, name] of codes) if (code && name?.trim()) (byCode.get(code) ?? byCode.set(code, new Set()).get(code)!).add(name.trim())
  for (const group of byCode.values()) {
    if (group.size < 2) continue
    const canonical = [...group].sort((a, b) => b.length - a.length)[0]
    for (const n of group) if (n !== canonical && !aliasByBase.has(clubBase(n))) aliasByBase.set(clubBase(n), canonical)
  }
  const viaAlias = (raw: string) => aliasByBase.get(clubBase(raw)) ?? raw

  const raws = new Set<string>()
  for (const n of names) if (n && n.trim()) raws.add(viaAlias(n.trim()))
  const bases = [...new Set([...raws].map(clubBase))]

  // base → key: abbreviations point at the unique longer base they are a prefix of
  const keyOfBase = new Map<string, string>()
  for (const b of bases) {
    const longer = bases.filter(o => o !== b && !o.includes("'") && o.length > b.length && abbreviates(b, o))
    keyOfBase.set(b, (longer.length === 1 ? longer[0] : b).replace(/'/g, ''))
  }

  // key → fullest raw spelling
  const displayOfKey = new Map<string, string>()
  for (const r of raws) {
    const k = keyOfBase.get(clubBase(r))!
    const cur = displayOfKey.get(k)
    if (!cur || r.length > cur.length) displayOfKey.set(k, r)
  }

  const key = (raw: string) => {
    if (!raw?.trim()) return ''
    const b = clubBase(viaAlias(raw.trim()))
    return keyOfBase.get(b) ?? b.replace(/'/g, '')
  }
  return { key, display: (raw: string) => displayOfKey.get(key(raw)) ?? raw }
}
