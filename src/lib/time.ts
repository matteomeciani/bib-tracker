export const TZ = 'Europe/Berlin'
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const H = 36e5

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
})
export const fmtDateTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
export const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
const fmtIsoDate = new Intl.DateTimeFormat('en-CA', { timeZone: TZ })
export const berlinDate = (t: number) => fmtIsoDate.format(t)
const fmtMonth = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, month: 'short', year: 'numeric' })

function berlinParts(t: number) {
  const p: Record<string, number> = {}
  for (const x of partsFmt.formatToParts(t)) if (x.type !== 'literal') p[x.type] = +x.value
  return p as { year: number; month: number; day: number; hour: number; minute: number }
}

// Berlin midnight of a calendar date; month is 1-based
const midnightCache = new Map<number, number>()
function berlinMidnight(y: number, m: number, d: number): number {
  const utc = Date.UTC(y, m - 1, d)
  let t = midnightCache.get(utc)
  if (t === undefined) {
    const p = berlinParts(utc)
    const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - utc
    t = utc - offset
    midnightCache.set(utc, t)
  }
  return t
}

export function minutesLabel(min: number): string {
  return `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
}

export interface Tick { t: number; label: string }

const HOUR_STEPS = [1, 2, 3, 6, 12]
const DAY_STEPS = [1, 2, 7, 14]

// axis ticks aligned to Berlin wall-clock hours, days, weeks or months
export function timeTicks(lo: number, hi: number, maxTicks: number): Tick[] {
  if (!(hi > lo) || maxTicks < 1) return []
  const span = hi - lo
  const start = berlinParts(lo - 864e5)
  const days: number[] = []
  for (let i = 0; ; i++) {
    const d = new Date(Date.UTC(start.year, start.month - 1, start.day + i))
    const m = berlinMidnight(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    if (m > hi) break
    days.push(m)
  }
  const inRange = (t: number) => t >= lo && t <= hi
  const hourStep = HOUR_STEPS.find(s => span / (s * H) <= maxTicks)
  if (hourStep) {
    const out: Tick[] = []
    for (const m of days) for (let h = 0; h < 24; h += hourStep) {
      const t = m + h * H
      if (inRange(t)) out.push({ t, label: h ? fmtTime.format(t) : fmtDay.format(t) })
    }
    return out
  }
  const dayStep = DAY_STEPS.find(s => span / (s * 864e5) <= maxTicks)
  if (dayStep) {
    // weekly steps land on Mondays
    return days
      .filter(t => inRange(t) && (dayStep < 7 ? Math.round(t / 864e5) % dayStep === 0 : (new Date(t + 12 * H).getUTCDay() === 1 && Math.round(t / 864e5 / 7) % (dayStep / 7) === 0)))
      .map(t => ({ t, label: fmtDay.format(t) }))
  }
  const months = days.filter(t => inRange(t) && berlinParts(t + 12 * H).day === 1)
  const stride = Math.ceil(months.length / maxTicks)
  return months.filter((_, i) => i % stride === 0).map(t => ({ t, label: fmtMonth.format(t) }))
}
