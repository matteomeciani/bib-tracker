import { describe, expect, it } from 'vitest'
import { binSeries, combine, dayProfile, latestByArea, parseCSV, weekHourGrid } from './data'
import { timeTicks } from './time'

const HEAD = 'scraped_at_utc,stand_local,area_id,area_name,occupied_pct,seats,status'
const row = (stand: string, id: string, name: string, pct: number, seats: number, status = 'gruen') =>
  `x,${stand},${id},${name},${pct},${seats},${status}`

const csv = [
  HEAD,
  row('2026-12-01T09:00:00+01:00', 'a3', 'Bibliotheksbereich A3', 50, 100),
  row('2026-12-01T09:00:00+01:00', 'eh', '"Bibliotheksbereich Schloss, Ehrenhof"', 80, 300),
  row('2026-12-08T09:00:00+01:00', 'a3', 'Bibliotheksbereich A3', 60, 100),
  row('2026-12-08T09:00:00+01:00', 'eh', '"Bibliotheksbereich Schloss, Ehrenhof"', 90, 300),
  row('2026-12-08T09:30:00+01:00', 'a3', 'Bibliotheksbereich A3', 70, 100, 'gelb'),
  row('2026-12-08T09:30:00+01:00', 'eh', '"Bibliotheksbereich Schloss, Ehrenhof"', 100, 300, 'rot'),
  '',
].join('\n')

describe('parseCSV', () => {
  const d = parseCSV(csv)
  it('groups rows into sorted snapshots with Berlin wall-clock fields', () => {
    expect(d.snaps).toHaveLength(3)
    expect(d.snaps[0]).toMatchObject({ date: '2026-12-01', dow: 1, min: 540 })
    expect(d.snaps[2].byArea.get('eh')).toEqual({ pct: 100, seats: 300, status: 'rot' })
  })
  it('assigns slots by first appearance and splits names', () => {
    expect(d.areas.map(a => [a.slot, a.kind, a.short])).toEqual([
      [0, 'Bibliotheksbereich', 'A3'],
      [1, 'Bibliotheksbereich', 'Schloss, Ehrenhof'],
    ])
  })
  it('keeps the collection time apart from the library timestamp', () => {
    const one = parseCSV(`${HEAD}\n2026-12-09T09:20:39+00:00,2026-12-09T10:17:00+01:00,a3,Bibliotheksbereich A3,50,100,gruen`)
    expect(one.snaps[0].t).toBe(Date.parse('2026-12-09T09:17:00Z'))
    expect(one.snaps[0].scraped).toBe(Date.parse('2026-12-09T09:20:39Z'))
  })
  it('rejects a CSV missing a column', () => {
    expect(() => parseCSV('a,b\n1,2')).toThrow(/scraped_at_utc/)
  })
})

describe('aggregation', () => {
  const d = parseCSV(csv)
  it('weights combined occupancy by seats', () => {
    expect(combine(d.snaps[0], ['a3', 'eh'])).toBeCloseTo((50 * 100 + 80 * 300) / 400)
    expect(combine(d.snaps[0], ['a3'])).toBe(50)
    expect(combine(d.snaps[0], ['nope'])).toBeNull()
  })
  it('breaks binned lines at gaps', () => {
    const pts = binSeries(d.snaps, 10 * 60e3, s => combine(s, ['a3']))
    expect(pts.map(p => p.v)).toEqual([50, null, 60, 70])
  })
  it('reports a 30-minute trend', () => {
    const l = latestByArea(d.snaps, d.areas)
    expect(l.get('a3')).toMatchObject({ reading: { pct: 70 }, trend: 10 })
  })
  it('builds the weekday x hour grid', () => {
    const g = weekHourGrid(d.snaps, ['a3'])
    expect(g.hours).toEqual([9])
    expect(g.mean[1][9]).toBeCloseTo((50 + 60 + 70) / 3)
    expect(g.n[1][9]).toBe(3)
  })
  it('separates today from earlier same weekdays', () => {
    const p = dayProfile(d.snaps, ['a3'], 1, '2026-12-08')
    expect(p.slots).toEqual([540, 570])
    expect(p.today).toEqual([60, 70])
    expect(p.mean).toEqual([50, null])
    expect(p.days).toBe(1)
  })
})

describe('timeTicks', () => {
  it('puts day ticks on Berlin midnight across DST', () => {
    const lo = Date.parse('2026-03-27T00:00:00+01:00'), hi = Date.parse('2026-04-02T00:00:00+02:00')
    const ticks = timeTicks(lo, hi, 8)
    expect(ticks[0].t).toBe(lo)
    expect(ticks.at(-1)!.t).toBe(hi)
  })
})
