<script lang="ts">
  import { line, curveMonotoneX } from 'd3-shape'
  import { Tween } from 'svelte/motion'
  import { cubicInOut } from 'svelte/easing'
  import { fade } from 'svelte/transition'
  import { binSeries, bisect, combine, type Area, type Point, type Snapshot } from './data'
  import { dur } from './motion'
  import { seriesColor } from './status'
  import { fmtDateTime, timeTicks } from './time'

  let { snaps, areas, rangeDays, combined }: {
    snaps: readonly Snapshot[]
    areas: readonly Area[]
    /** 0 = all data */
    rangeDays: number
    combined: boolean
  } = $props()

  const uid = $props.id()
  const height = 300
  const m = { top: 10, right: 14, bottom: 26, left: 40 }
  const ih = height - m.top - m.bottom
  const BINS = [5, 10, 15, 20, 30, 60, 120, 180, 360, 720, 1440].map(x => x * 60e3)

  let width = $state(0)
  const iw = $derived(Math.max(1, width - m.left - m.right))

  const first = $derived(snaps[0]?.t ?? 0)
  const last = $derived(snaps.at(-1)?.t ?? 0)
  const targetLo = $derived(rangeDays ? Math.max(first, last - rangeDays * 864e5) : first)
  // the domain tweens, so switching ranges zooms instead of jumping
  const lo = Tween.of(() => targetLo, { duration: dur(650), easing: cubicInOut })
  const hi = Tween.of(() => Math.max(last, targetLo + 36e5), { duration: dur(650), easing: cubicInOut })

  const x = $derived((t: number) => m.left + ((t - lo.current) / (hi.current - lo.current)) * iw)
  const y = (v: number) => m.top + (1 - v / 100) * ih

  const binMs = $derived.by(() => {
    const want = (hi.current - lo.current) / (iw / 3)
    return BINS.find(b => b >= want) ?? BINS[BINS.length - 1]
  })

  interface Series { id: string; label: string; color: string; pts: Point[] }

  const series = $derived.by((): Series[] => {
    const slice = snaps.slice(bisect(snaps, lo.current - 2 * binMs), bisect(snaps, hi.current + 2 * binMs))
    if (combined && areas.length > 1) {
      const ids = areas.map(a => a.id)
      return [{ id: '__all', label: 'Selected libraries, seat-weighted', color: 'var(--text-primary)', pts: binSeries(slice, binMs, s => combine(s, ids)) }]
    }
    return areas.map(a => ({
      id: a.id, label: a.short, color: seriesColor(a.slot),
      pts: binSeries(slice, binMs, s => s.byArea.get(a.id)?.pct ?? null),
    }))
  })

  const lineGen = $derived(line<Point>().defined(p => p.v !== null).x(p => x(p.t)).y(p => y(p.v!)).curve(curveMonotoneX))

  const xTicks = $derived(timeTicks(lo.current, hi.current, Math.max(2, Math.min(9, Math.floor(iw / 95)))))
  const empty = $derived(series.every(s => !s.pts.length))

  // hover / keyboard crosshair, kept in data time so it survives zooming
  let svg: SVGSVGElement | undefined = $state()
  let hoverT = $state<number | null>(null)

  function nearest(pts: Point[], t: number): Point | null {
    let a = 0, b = pts.length
    while (a < b) { const mid = (a + b) >> 1; if (pts[mid].t < t) a = mid + 1; else b = mid }
    let best: Point | null = null
    for (let i = a - 2; i <= a + 1; i++) {
      const p = pts[i]
      if (p && p.v !== null && (!best || Math.abs(p.t - t) < Math.abs(best.t - t))) best = p
    }
    return best
  }

  const hover = $derived.by(() => {
    if (hoverT === null) return null
    const tol = Math.max(binMs * 1.5, 20 * 60e3)
    const rows = series
      .map(s => ({ s, p: nearest(s.pts, hoverT!) }))
      .filter((r): r is { s: Series; p: Point & { v: number } } => !!r.p && Math.abs(r.p.t - hoverT!) <= tol)
    if (!rows.length) return null
    const t = rows.reduce((a, b) => (Math.abs(b.p.t - hoverT!) < Math.abs(a.p.t - hoverT!) ? b : a)).p.t
    return { t, rows: rows.sort((a, b) => b.p.v - a.p.v) }
  })

  function onMove(e: PointerEvent) {
    const rect = svg!.getBoundingClientRect()
    const px = Math.min(iw, Math.max(0, e.clientX - rect.left - m.left))
    hoverT = lo.current + (px / iw) * (hi.current - lo.current)
  }

  function onKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 12 * binMs : binMs
    const cur = hover?.t ?? hi.current
    if (e.key === 'ArrowLeft') hoverT = Math.max(lo.current, cur - step)
    else if (e.key === 'ArrowRight') hoverT = Math.min(hi.current, cur + step)
    else if (e.key === 'Home') hoverT = lo.current
    else if (e.key === 'End') hoverT = hi.current
    else if (e.key === 'Escape') hoverT = null
    else return
    e.preventDefault()
  }

  // relief table: per-library summary over the selected range
  const summary = $derived.by(() => {
    const slice = snaps.slice(bisect(snaps, targetLo))
    return areas.map(a => {
      let sum = 0, n = 0, min = Infinity, max = -Infinity
      for (const s of slice) {
        const r = s.byArea.get(a.id)
        if (!r) continue
        sum += r.pct; n++; min = Math.min(min, r.pct); max = Math.max(max, r.pct)
      }
      return { a, mean: n ? Math.round(sum / n) : null, min, max, n }
    })
  })
</script>

<div class="chart" bind:clientWidth={width}>
  {#if width}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (custom keyboard crosshair) -->
    <svg
      bind:this={svg}
      {width}
      {height}
      role="application"
      aria-roledescription="chart"
      aria-label="Occupancy over time. Use arrow keys to read values."
      tabindex="0"
      onpointermove={onMove}
      onpointerdown={onMove}
      onpointerleave={() => (hoverT = null)}
      onkeydown={onKey}
      onblur={() => (hoverT = null)}
    >
      <defs>
        <clipPath id="clip-{uid}"><rect x={m.left} y={0} width={iw} height={height} /></clipPath>
      </defs>
      <g class="axis">
        {#each [0, 25, 50, 75, 100] as v}
          <line class={v ? 'grid' : 'base'} x1={m.left} x2={m.left + iw} y1={y(v)} y2={y(v)} />
          <text x={m.left - 8} y={y(v)} dy="0.32em" text-anchor="end">{v}%</text>
        {/each}
        {#each xTicks as tk (tk.t)}
          <text x={x(tk.t)} y={height - 6} text-anchor="middle">{tk.label}</text>
        {/each}
      </g>
      <g clip-path="url(#clip-{uid})">
        {#each series as s (s.id)}
          <path d={lineGen(s.pts)} class="line" stroke={s.color} transition:fade={{ duration: dur(300) }} />
        {/each}
      </g>
      {#if hover}
        <line class="crosshair" x1={x(hover.t)} x2={x(hover.t)} y1={m.top} y2={m.top + ih} />
        {#each hover.rows as r (r.s.id)}
          <circle cx={x(r.p.t)} cy={y(r.p.v)} r="4" fill={r.s.color} class="dot" />
        {/each}
      {/if}
    </svg>

    {#if hover}
      {@const px = x(hover.t)}
      {@const flip = px > width - 190}
      <div class="tip" style:left="{flip ? px - 12 : px + 12}px" style:top="{m.top}px" style:transform={flip ? 'translateX(-100%)' : ''}>
        <div class="title">{fmtDateTime.format(hover.t)}</div>
        {#each hover.rows as r (r.s.id)}
          <div class="row"><i style:background={r.s.color}></i><strong>{Math.round(r.p.v)}%</strong><span>{r.s.label}</span></div>
        {/each}
      </div>
    {/if}

    {#if empty}<div class="empty">No data in this range yet.</div>{/if}
  {/if}
</div>

{#if series.length > 1}
  <div class="legend">
    {#each series as s (s.id)}<span><i style:background={s.color}></i>{s.label}</span>{/each}
  </div>
{/if}

<details class="table-view">
  <summary>Table view</summary>
  <div class="scroll-x">
    <table class="datatable">
      <thead><tr><th>Library</th><th>Mean</th><th>Min</th><th>Max</th><th>Samples</th></tr></thead>
      <tbody>
        {#each summary as r (r.a.id)}
          <tr><th>{r.a.name}</th>
            {#if r.n}<td>{r.mean}%</td><td>{r.min}%</td><td>{r.max}%</td>{:else}<td>–</td><td>–</td><td>–</td>{/if}
            <td>{r.n}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</details>

<style>
  .chart { position: relative; height: 300px; margin-top: 14px; }
  svg { display: block; overflow: visible; touch-action: pan-y; }
  svg:focus { outline: none; }
  svg:focus-visible { outline: 2px solid var(--series-1); outline-offset: 4px; border-radius: 4px; }
  .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .crosshair { stroke: var(--axis); stroke-width: 1; }
  .dot { stroke: var(--surface-1); stroke-width: 2; }
  .empty { position: absolute; inset: 0; display: grid; place-items: center; color: var(--text-secondary); font-size: 13px; pointer-events: none; }
</style>
