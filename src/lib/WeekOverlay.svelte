<script lang="ts">
  import { line, curveMonotoneX } from 'd3-shape'
  import { fade } from 'svelte/transition'
  import { dayProfile, type Snapshot } from './data'
  import { dur } from './motion'
  import { seriesColor } from './status'
  import { DAYS, DAYS_LONG, fmtDay, minutesLabel } from './time'

  let { snaps, ids, live }: {
    snaps: readonly Snapshot[]
    ids: readonly string[]
    /** whether the latest data is from today */
    live: boolean
  } = $props()

  const SLOT = 30
  // today is still incomplete, so it stays out of the averages
  const partial = $derived(live ? snaps[snaps.length - 1].date : null)
  const toMap = (slots: number[], values: (number | null)[]) =>
    new Map(slots.flatMap((s, k) => values[k] === null ? [] : [[s, values[k]!] as const]))

  interface Series { key: string; label: string; short: string; color: string; at: Map<number, number>; avg?: boolean }

  const weekdays = $derived(DAYS.map((short, dow) => {
    const p = dayProfile(snaps, ids, dow, partial, SLOT)
    return { key: short, dow, short, label: DAYS_LONG[dow], color: seriesColor(dow), days: p.days, at: toMap(p.slots, p.mean) }
  }))
  let hidden = $state<number[]>([])
  const toggle = (dow: number) => (hidden = hidden.includes(dow) ? hidden.filter(d => d !== dow) : [...hidden, dow])

  const PERIODS = [2, 3, 4, 5, 6, 7, 14, 30]
  let mode = $state<'weekday' | 'period'>('weekday')
  let period = $state(7)
  let showAvg = $state(false)

  const byDate = $derived.by(() => {
    const out = new Map<string, Snapshot[]>()
    for (const s of snaps) {
      const day = out.get(s.date)
      if (day) day.push(s)
      else out.set(s.date, [s])
    }
    return out
  })
  const recent = $derived([...byDate].slice(-period).map(([date, day]) => {
    const p = dayProfile(day, ids, day[0].dow, date, SLOT)
    const name = date === partial ? 'Today so far' : fmtDay.format(day[0].t)
    // beyond a week the weekday colors would repeat, so single days recede behind the average
    const color = period > 7 ? 'var(--axis)' : seriesColor(day[0].dow)
    return { key: date, label: name, short: name, color, at: toMap(p.slots, p.today) }
  }))
  const average = $derived.by((): Series | null => {
    const complete = recent.filter(d => d.key !== partial)
    if (complete.length < 2) return null
    const at = new Map<number, number>()
    for (const s of new Set(complete.flatMap(d => [...d.at.keys()]))) {
      const v = complete.flatMap(d => d.at.get(s) ?? [])
      at.set(s, v.reduce((a, b) => a + b, 0) / v.length)
    }
    const label = `Average of ${complete.length} days`
    return { key: 'avg', label, short: 'Average', color: 'var(--text-primary)', at, avg: true }
  })

  const shown = $derived<Series[]>(mode === 'weekday'
    ? weekdays.filter(d => d.at.size && !hidden.includes(d.dow))
    : [...recent, ...(showAvg && average ? [average] : [])].filter(d => d.at.size))

  // the axis spans every candidate line, so toggling one does not rescale it
  const slots = $derived.by(() => {
    const used = (mode === 'weekday' ? weekdays : recent).flatMap(d => [...d.at.keys()])
    if (!used.length) return []
    const lo = Math.min(...used), hi = Math.max(...used)
    return Array.from({ length: (hi - lo) / SLOT + 1 }, (_, k) => lo + k * SLOT)
  })

  const height = 300
  const m = { top: 10, right: 14, bottom: 26, left: 40 }
  const ih = height - m.top - m.bottom
  let width = $state(0)
  const iw = $derived(Math.max(1, width - m.left - m.right))
  const x0 = $derived(slots[0] ?? 480)
  const x1 = $derived((slots[slots.length - 1] ?? 1320) + SLOT)
  const x = $derived((min: number) => m.left + ((min - x0) / Math.max(1, x1 - x0)) * iw)
  const y = (v: number) => m.top + (1 - v / 100) * ih
  const lineGen = $derived(line<{ s: number; v: number | undefined }>().defined(d => d.v !== undefined).x(d => x(d.s + SLOT / 2)).y(d => y(d.v!)).curve(curveMonotoneX))

  const xTicks = $derived.by(() => {
    const every = iw / ((x1 - x0) / 60) < 34 ? 180 : 120
    const out: number[] = []
    for (let t = Math.ceil(x0 / every) * every; t <= x1; t += every) out.push(t)
    return out
  })

  let svg: SVGSVGElement | undefined = $state()
  let hoverK = $state<number | null>(null)
  const hover = $derived.by(() => {
    if (hoverK === null || slots[hoverK] === undefined) return null
    const s = slots[hoverK]
    // with many days the tooltip only lists the average and today
    const listed = mode === 'period' && period > 7 ? shown.filter(d => d.avg || d.key === partial) : shown
    const rows = listed.flatMap(d => d.at.has(s) ? [{ ...d, v: d.at.get(s)! }] : []).sort((a, b) => b.v - a.v)
    return { s, rows }
  })
  function onMove(e: PointerEvent) {
    const rect = svg!.getBoundingClientRect()
    const min = x0 + ((e.clientX - rect.left - m.left) / iw) * (x1 - x0)
    hoverK = Math.max(0, Math.min(slots.length - 1, Math.floor((min - x0) / SLOT)))
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') hoverK = Math.max(0, (hoverK ?? 0) - 1)
    else if (e.key === 'ArrowRight') hoverK = Math.min(slots.length - 1, (hoverK ?? -1) + 1)
    else if (e.key === 'Escape') hoverK = null
    else return
    e.preventDefault()
  }
</script>

<div class="head">
  <div>
    <h3>Days compared</h3>
    <p class="sub">
      {#if mode === 'weekday'}
        Average occupancy through the day for each weekday
      {:else}
        Occupancy through the day, {recent.length < period ? `all ${recent.length} days recorded so far` : `last ${period} days`}
      {/if}
    </p>
  </div>
  <div class="controls">
    <div class="seg" role="group" aria-label="Compare by">
      <button aria-pressed={mode === 'weekday'} onclick={() => (mode = 'weekday')}>By weekday</button>
      <button aria-pressed={mode === 'period'} onclick={() => (mode = 'period')}>Recent days</button>
    </div>
    {#if mode === 'weekday'}
      <div class="seg" role="group" aria-label="Weekdays shown">
        {#each weekdays as d (d.dow)}
          <button aria-pressed={!!d.at.size && !hidden.includes(d.dow)} disabled={!d.at.size} onclick={() => toggle(d.dow)}>
            <i style:background={d.color}></i>{d.short}
          </button>
        {/each}
      </div>
    {:else}
      <div class="seg" role="group" aria-label="Number of days">
        {#each PERIODS as n}
          <button aria-pressed={period === n} onclick={() => (period = n)}>{n}d</button>
        {/each}
      </div>
      <div class="seg" role="group" aria-label="Average line">
        <button aria-pressed={showAvg} disabled={!average} onclick={() => (showAvg = !showAvg)}>Average</button>
      </div>
    {/if}
  </div>
</div>

<div class="chart" bind:clientWidth={width}>
  {#if width && shown.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (custom keyboard crosshair) -->
    <svg
      bind:this={svg}
      {width}
      {height}
      role="application"
      aria-roledescription="chart"
      aria-label="Occupancy through the day, compared across days. Use arrow keys to read values."
      tabindex="0"
      onpointermove={onMove}
      onpointerdown={onMove}
      onpointerleave={() => (hoverK = null)}
      onkeydown={onKey}
      onblur={() => (hoverK = null)}
    >
      <g class="axis">
        {#each [0, 25, 50, 75, 100] as v}
          <line class={v ? 'grid' : 'base'} x1={m.left} x2={m.left + iw} y1={y(v)} y2={y(v)} />
          <text x={m.left - 8} y={y(v)} dy="0.32em" text-anchor="end">{v}%</text>
        {/each}
        {#each xTicks as t}
          <text x={x(t)} y={height - 6} text-anchor="middle">{minutesLabel(t)}</text>
        {/each}
      </g>
      {#each shown as d (d.key)}
        <path d={lineGen(slots.map(s => ({ s, v: d.at.get(s) })))} class="line" class:avg={d.avg} stroke={d.color} transition:fade={{ duration: dur(300) }} />
      {/each}
      {#if hover}
        <line class="crosshair" x1={x(hover.s + SLOT / 2)} x2={x(hover.s + SLOT / 2)} y1={m.top} y2={m.top + ih} />
        {#each hover.rows as r (r.key)}
          <circle cx={x(hover.s + SLOT / 2)} cy={y(r.v)} r="4" fill={r.color} class="dot" />
        {/each}
      {/if}
    </svg>

    {#if hover?.rows.length}
      {@const px = x(hover.s + SLOT / 2)}
      {@const flip = px > width - 200}
      <div class="tip" style:left="{flip ? px - 12 : px + 12}px" style:top="{m.top}px" style:transform={flip ? 'translateX(-100%)' : ''}>
        <div class="title">{minutesLabel(hover.s)}–{minutesLabel(hover.s + SLOT)}</div>
        {#each hover.rows as r (r.key)}
          <div class="row"><i style:background={r.color}></i><strong>{Math.round(r.v)}%</strong><span>{r.label}</span></div>
        {/each}
      </div>
    {/if}
  {:else if width}
    <div class="empty">{slots.length ? 'No weekday selected.' : mode === 'weekday' ? 'No complete days recorded yet.' : 'No data yet.'}</div>
  {/if}
</div>

{#if mode === 'period'}
  <div class="legend">
    {#if period > 7}<span><i style:background="var(--axis)"></i>Single days</span>{/if}
    {#each shown.filter(d => period <= 7 || d.avg) as d (d.key)}<span><i style:background={d.color}></i>{d.label}</span>{/each}
  </div>
{/if}

<details class="table-view">
  <summary>Table view</summary>
  <div class="scroll-x">
    <table class="datatable">
      <thead><tr><th>Time</th>{#each shown as d (d.key)}<th>{d.short}</th>{/each}</tr></thead>
      <tbody>
        {#each slots as s (s)}
          <tr><th>{minutesLabel(s)}</th>{#each shown as d (d.key)}<td>{d.at.has(s) ? `${Math.round(d.at.get(s)!)}%` : '–'}</td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  </div>
</details>

<style>
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px 16px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; }
  .seg { flex-wrap: wrap; }
  .seg button { display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; }
  .seg i { width: 8px; height: 8px; border-radius: 50%; }
  .seg button[aria-pressed="false"] i { opacity: 0.3; }
  .seg button:disabled { cursor: default; opacity: 0.4; }
  .chart { position: relative; height: 300px; margin-top: 14px; }
  svg { display: block; overflow: visible; touch-action: pan-y; }
  svg:focus { outline: none; }
  svg:focus-visible { outline: 2px solid var(--series-1); outline-offset: 4px; border-radius: 4px; }
  .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .line.avg { stroke-width: 3.5; }
  .crosshair { stroke: var(--axis); stroke-width: 1; }
  .dot { stroke: var(--surface-1); stroke-width: 2; }
  .empty { height: 100%; display: grid; place-items: center; color: var(--text-secondary); font-size: 13px; }
</style>
