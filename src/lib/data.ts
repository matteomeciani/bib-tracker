export interface Area {
  id: string
  name: string
  kind: string
  short: string
  /** 0-based categorical slot, fixed by first appearance in the CSV */
  slot: number
}

export interface Reading { pct: number; seats: number; status: string }

export interface Snapshot {
  /** the library page's own "Stand" timestamp */
  t: number
  /** when the scraper collected this reading */
  scraped: number
  /** Berlin calendar date, YYYY-MM-DD */
  date: string
  /** 0 = Monday */
  dow: number
  /** Berlin minutes since midnight */
  min: number
  byArea: Map<string, Reading>
}

export interface Dataset { areas: Area[]; snaps: Snapshot[] }

function splitLine(line: string): string[] {
  if (!line.includes('"')) return line.split(',')
  const out: string[] = []
  let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out
}

const dowCache = new Map<string, number>()
function dowOf(date: string): number {
  let d = dowCache.get(date)
  if (d === undefined) {
    d = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7
    dowCache.set(date, d)
  }
  return d
}

export function parseCSV(text: string): Dataset {
  const lines = text.split(/\r?\n/).filter(Boolean)
  const head = splitLine(lines.shift() ?? '')
  const col = (n: string) => {
    const i = head.indexOf(n)
    if (i < 0) throw new Error(`CSV column "${n}" missing`)
    return i
  }
  const [cScraped, cStand, cId, cName, cPct, cSeats, cStatus] =
    ['scraped_at_utc', 'stand_local', 'area_id', 'area_name', 'occupied_pct', 'seats', 'status'].map(col)

  const areas = new Map<string, Area>()
  const snaps = new Map<number, Snapshot>()
  for (const line of lines) {
    const v = splitLine(line)
    const stand = v[cStand]
    const t = Date.parse(stand)
    if (Number.isNaN(t)) continue
    const id = v[cId]
    if (!areas.has(id)) {
      const name = v[cName]
      const sp = name.indexOf(' ')
      areas.set(id, {
        id, name,
        kind: sp > 0 ? name.slice(0, sp) : 'Area',
        short: sp > 0 ? name.slice(sp + 1) : name,
        slot: areas.size,
      })
    }
    let s = snaps.get(t)
    if (!s) {
      // stand_local is already Berlin wall-clock time, so read it straight off the string
      const date = stand.slice(0, 10)
      const scraped = Date.parse(v[cScraped])
      s = { t, scraped: Number.isNaN(scraped) ? t : scraped, date, dow: dowOf(date), min: +stand.slice(11, 13) * 60 + +stand.slice(14, 16), byArea: new Map() }
      snaps.set(t, s)
    }
    s.byArea.set(id, { pct: +v[cPct], seats: +v[cSeats], status: v[cStatus] })
  }
  return { areas: [...areas.values()], snaps: [...snaps.values()].sort((a, b) => a.t - b.t) }
}

/** Seat-weighted occupancy of the given areas, over those present in the snapshot. */
export function combine(s: Snapshot, ids: readonly string[]): number | null {
  let w = 0, sum = 0
  for (const id of ids) {
    const r = s.byArea.get(id)
    if (r) { sum += r.pct * r.seats; w += r.seats }
  }
  return w ? sum / w : null
}

/** Index of the first snapshot with t >= x. */
export function bisect(snaps: readonly Snapshot[], x: number): number {
  let lo = 0, hi = snaps.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (snaps[mid].t < x) lo = mid + 1
    else hi = mid
  }
  return lo
}

export interface Point { t: number; v: number | null }

export const GAP_MS = 45 * 60e3

/**
 * Mean of `get` over fixed time bins aligned to multiples of binMs.
 * A { v: null } point is inserted wherever the data has a gap, so lines break there.
 */
export function binSeries(snaps: readonly Snapshot[], binMs: number, get: (s: Snapshot) => number | null): Point[] {
  const out: Point[] = []
  let key = NaN, sumT = 0, sumV = 0, n = 0
  const flush = () => {
    if (!n) return
    const t = sumT / n
    const prev = out[out.length - 1]
    if (prev && t - prev.t > Math.max(GAP_MS, 2.5 * binMs)) out.push({ t: prev.t + 1, v: null })
    out.push({ t, v: sumV / n })
  }
  for (const s of snaps) {
    const v = get(s)
    if (v === null) continue
    const k = Math.floor(s.t / binMs)
    if (k !== key) { flush(); key = k; sumT = sumV = n = 0 }
    sumT += s.t; sumV += v; n++
  }
  flush()
  return out
}

export interface Latest { reading: Reading; t: number; trend: number | null }

/** Most recent reading per area, with the change against the reading ~30 min earlier. */
export function latestByArea(snaps: readonly Snapshot[], areas: readonly Area[]): Map<string, Latest> {
  const out = new Map<string, Latest>()
  for (const a of areas) {
    let i = snaps.length - 1
    while (i >= 0 && !snaps[i].byArea.has(a.id)) i--
    if (i < 0) continue
    const s = snaps[i], reading = s.byArea.get(a.id)!
    let trend: number | null = null
    for (let j = i - 1; j >= 0; j--) {
      const dt = s.t - snaps[j].t
      if (dt > 60 * 60e3) break
      const r = snaps[j].byArea.get(a.id)
      if (r && dt >= 25 * 60e3) { trend = reading.pct - r.pct; break }
    }
    out.set(a.id, { reading, t: s.t, trend })
  }
  return out
}

export interface Grid {
  hours: number[]
  /** [dow][hour] mean occupancy, null where there is no data */
  mean: (number | null)[][]
  n: number[][]
}

export function weekHourGrid(snaps: readonly Snapshot[], ids: readonly string[]): Grid {
  const sum = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  const n = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
  let lo = 24, hi = -1
  for (const s of snaps) {
    const v = combine(s, ids)
    if (v === null) continue
    const h = Math.floor(s.min / 60)
    sum[s.dow][h] += v; n[s.dow][h]++
    lo = Math.min(lo, h); hi = Math.max(hi, h)
  }
  const hours: number[] = []
  for (let h = lo; h <= hi; h++) hours.push(h)
  return { hours, mean: sum.map((row, d) => row.map((x, h) => n[d][h] ? x / n[d][h] : null)), n }
}

export interface DayProfile {
  /** slot start, minutes since midnight */
  slots: number[]
  today: (number | null)[]
  mean: (number | null)[]
  p25: (number | null)[]
  p75: (number | null)[]
  /** number of earlier days the typical profile is built from */
  days: number
}

function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q, lo = Math.floor(i)
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo)
}

/**
 * Per-slot profile for one weekday: the given date's values, and the mean and
 * interquartile range across every other date with that weekday.
 */
export function dayProfile(snaps: readonly Snapshot[], ids: readonly string[], dow: number, date: string | null, slotMin = 30): DayProfile {
  const nSlots = 1440 / slotMin
  const perDate = new Map<string, { sum: number[]; n: number[] }>()
  for (const s of snaps) {
    if (s.dow !== dow) continue
    const v = combine(s, ids)
    if (v === null) continue
    let d = perDate.get(s.date)
    if (!d) { d = { sum: Array(nSlots).fill(0), n: Array(nSlots).fill(0) }; perDate.set(s.date, d) }
    const k = Math.floor(s.min / slotMin)
    d.sum[k] += v; d.n[k]++
  }
  const avg = (d: { sum: number[]; n: number[] }, k: number) => d.n[k] ? d.sum[k] / d.n[k] : null
  const target = date ? perDate.get(date) : undefined
  const others = [...perDate].filter(([k]) => k !== date).map(([, d]) => d)

  const today: (number | null)[] = [], mean: (number | null)[] = [], p25: (number | null)[] = [], p75: (number | null)[] = []
  const slots: number[] = []
  let first = nSlots, last = -1
  for (let k = 0; k < nSlots; k++) {
    if (target?.n[k] || others.some(d => d.n[k])) { first = Math.min(first, k); last = k }
  }
  for (let k = first; k <= last; k++) {
    slots.push(k * slotMin)
    today.push(target ? avg(target, k) : null)
    const vals = others.map(d => avg(d, k)).filter((x): x is number => x !== null).sort((a, b) => a - b)
    mean.push(vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null)
    p25.push(vals.length >= 3 ? quantile(vals, 0.25) : null)
    p75.push(vals.length >= 3 ? quantile(vals, 0.75) : null)
  }
  return { slots, today, mean, p25, p75, days: others.length }
}
