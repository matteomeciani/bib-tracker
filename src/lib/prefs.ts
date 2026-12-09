export type Theme = 'system' | 'light' | 'dark'

export interface Prefs {
  /** null = every library, including ones that appear later */
  areas: string[] | null
  range: number
  combined: boolean
  theme: Theme
}

const KEY = 'bib-tracker:prefs'
const RANGES = [1, 7, 30, 0]
const DEFAULTS: Prefs = { areas: null, range: 7, combined: false, theme: 'system' }

// URL wins over localStorage, so a shared link shows what the sender saw
export function loadPrefs(): Prefs {
  let saved: Partial<Prefs> = {}
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { /* ignore corrupt storage */ }
  const q = new URLSearchParams(location.search)
  const p: Prefs = { ...DEFAULTS, ...saved }
  if (q.has('areas')) p.areas = q.get('areas')!.split(',').filter(Boolean)
  if (q.has('range')) p.range = +q.get('range')!
  if (q.has('view')) p.combined = q.get('view') === 'combined'
  if (!RANGES.includes(p.range)) p.range = DEFAULTS.range
  if (!['system', 'light', 'dark'].includes(p.theme)) p.theme = 'system'
  return p
}

export function savePrefs(p: Prefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* private mode */ }
  const q = new URLSearchParams()
  if (p.areas) q.set('areas', p.areas.join(','))
  if (p.range !== DEFAULTS.range) q.set('range', String(p.range))
  if (p.combined) q.set('view', 'combined')
  const s = q.toString()
  history.replaceState(null, '', s ? `?${s.replaceAll('%2C', ',')}` : location.pathname)
}
