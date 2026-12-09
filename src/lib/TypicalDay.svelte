<script lang="ts">
  import { area as areaShape, line, curveMonotoneX } from 'd3-shape'
  import { fade } from 'svelte/transition'
  import { dayProfile, type Snapshot } from './data'
  import { dur } from './motion'
  import { DAYS, DAYS_LONG, fmtDay, minutesLabel } from './time'

  let { snaps, ids, live }: {
    snaps: readonly Snapshot[]
    ids: readonly string[]
    /** whether the latest data is from today */
    live: boolean
  } = $props()

  const SLOT = 30
  const latest = $derived(snaps[snaps.length - 1])
  let picked = $state<number | null>(null)
  const dow = $derived(picked ?? latest.dow)
  const isToday = $derived(dow === latest.dow)
  const dayName = $derived(live ? 'Today' : fmtDay.format(latest.t))
  const p = $derived(dayProfile(snaps, ids, dow, isToday ? latest.date : null, SLOT))

  const height = 260
  const m = { top: 10, right: 14, bottom: 26, left: 40 }
  const ih = height - m.top - m.bottom
  let width = $state(0)
  const iw = $derived(Math.max(1, width - m.left - m.right))
  const x0 = $derived(p.slots[0] ?? 480)
  const x1 = $derived((p.slots[p.slots.length - 1] ?? 1320) + SLOT)
  const x = $derived((min: number) => m.left + ((min - x0) / Math.max(1, x1 - x0)) * iw)
  const y = (v: number) => m.top + (1 - v / 100) * ih

  type P = { k: number; v: number | null; v2?: number | null }
  const mid = (k: number) => p.slots[k] + SLOT / 2
  const lineGen = $derived(line<P>().defined(d => d.v !== null).x(d => x(mid(d.k))).y(d => y(d.v!)).curve(curveMonotoneX))
  const bandGen = $derived(areaShape<P>().defined(d => d.v !== null && d.v2 != null).x(d => x(mid(d.k))).y0(d => y(d.v!)).y1(d => y(d.v2!)).curve(curveMonotoneX))

  const todayPts = $derived(p.today.map((v, k) => ({ k, v })))
  const meanPts = $derived(p.mean.map((v, k) => ({ k, v })))
  const bandPts = $derived(p.p25.map((v, k) => ({ k, v, v2: p.p75[k] })))
  const hasBand = $derived(p.p25.some(v => v !== null))
  const nowK = $derived.by(() => {
    for (let k = p.today.length - 1; k >= 0; k--) if (p.today[k] !== null) return k
    return -1
  })

  const xTicks = $derived.by(() => {
    const every = iw / ((x1 - x0) / 60) < 34 ? 180 : 120
    const out: number[] = []
    for (let t = Math.ceil(x0 / every) * every; t <= x1; t += every) out.push(t)
    return out
  })

  const insight = $derived.by(() => {
    let peak = -1
    p.mean.forEach((v, k) => { if (v !== null && (peak < 0 || v > p.mean[peak]!)) peak = k })
    if (peak < 0) return null
    let vsTypical: number | null = null
    if (live && isToday && nowK >= 0 && p.mean[nowK] !== null) vsTypical = Math.round(p.today[nowK]! - p.mean[nowK]!)
    return { peakFrom: p.slots[peak], peakV: Math.round(p.mean[peak]!), vsTypical }
  })

  const caption = $derived.by(() => {
    const day = DAYS_LONG[dow]
    if (!p.days) return isToday ? `${live ? 'Today so far' : dayName}. No earlier ${day}s recorded yet to compare with.` : `No ${day}s recorded yet.`
    const base = `average of ${p.days} ${isToday ? 'earlier ' : ''}${day}${p.days === 1 ? '' : 's'}`
    return `${isToday ? `${dayName} vs. the ${base}` : `The ${base}`}${hasBand ? ', middle 50% of days shaded' : ''}`
  })

  let svg: SVGSVGElement | undefined = $state()
  let hoverK = $state<number | null>(null)
  function onMove(e: PointerEvent) {
    const rect = svg!.getBoundingClientRect()
    const min = x0 + ((e.clientX - rect.left - m.left) / iw) * (x1 - x0)
    hoverK = Math.max(0, Math.min(p.slots.length - 1, Math.floor((min - x0) / SLOT)))
  }
  function onKey(e: KeyboardEvent) {
    const n = p.slots.length
    if (!n) return
    const cur = hoverK ?? (nowK >= 0 ? nowK : 0)
    if (e.key === 'ArrowLeft') hoverK = Math.max(0, cur - 1)
    else if (e.key === 'ArrowRight') hoverK = Math.min(n - 1, cur + 1)
    else if (e.key === 'Escape') hoverK = null
    else return
    e.preventDefault()
  }
</script>

<div class="head">
  <p class="sub">{caption}</p>
  <div class="seg" role="group" aria-label="Weekday">
    {#each DAYS as d, i}
      <button aria-pressed={dow === i} onclick={() => (picked = i === latest.dow ? null : i)}>{d}{#if i === latest.dow}<span class="today-dot" aria-label="today"></span>{/if}</button>
    {/each}
  </div>
</div>

{#if insight}
  <p class="insight">
    {#if insight.vsTypical !== null}
      {@const d = insight.vsTypical}
      Right now {Math.abs(d) < 3 ? 'about as busy as usual' : `${Math.abs(d)} pts ${d > 0 ? 'busier' : 'quieter'} than usual`}.
    {/if}
    Usually busiest around <strong>{minutesLabel(insight.peakFrom)}–{minutesLabel(insight.peakFrom + SLOT)}</strong> ({insight.peakV}% occupied).
  </p>
{/if}

<div class="chart" bind:clientWidth={width}>
  {#if width && p.slots.length}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (custom keyboard crosshair) -->
    <svg
      bind:this={svg}
      {width}
      {height}
      role="application"
      aria-roledescription="chart"
      aria-label="Occupancy through the day. Use arrow keys to read values."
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
      {#key `${dow}|${ids.join()}`}
        <g in:fade={{ duration: dur(350) }}>
          {#if hasBand}<path d={bandGen(bandPts)} class="band" />{/if}
          <path d={lineGen(meanPts)} class="line mean" />
          {#if isToday}<path d={lineGen(todayPts)} class="line today" />{/if}
        </g>
      {/key}
      {#if isToday && nowK >= 0 && hoverK === null}
        <circle cx={x(mid(nowK))} cy={y(p.today[nowK]!)} r="4.5" class="dot now" />
      {/if}
      {#if hoverK !== null}
        <line class="crosshair" x1={x(mid(hoverK))} x2={x(mid(hoverK))} y1={m.top} y2={m.top + ih} />
        {#if p.mean[hoverK] !== null}<circle cx={x(mid(hoverK))} cy={y(p.mean[hoverK]!)} r="4" class="dot mean" />{/if}
        {#if isToday && p.today[hoverK] !== null}<circle cx={x(mid(hoverK))} cy={y(p.today[hoverK]!)} r="4" class="dot now" />{/if}
      {/if}
    </svg>

    {#if hoverK !== null}
      {@const px = x(mid(hoverK))}
      {@const flip = px > width - 200}
      <div class="tip" style:left="{flip ? px - 12 : px + 12}px" style:top="{m.top}px" style:transform={flip ? 'translateX(-100%)' : ''}>
        <div class="title">{DAYS[dow]} {minutesLabel(p.slots[hoverK])}–{minutesLabel(p.slots[hoverK] + SLOT)}</div>
        {#if isToday}
          <div class="row"><i style:background="var(--text-primary)"></i><strong>{p.today[hoverK] === null ? '–' : `${Math.round(p.today[hoverK]!)}%`}</strong><span>{dayName}</span></div>
        {/if}
        <div class="row"><i style:background="var(--text-secondary)"></i><strong>{p.mean[hoverK] === null ? '–' : `${Math.round(p.mean[hoverK]!)}%`}</strong><span>Typical</span></div>
        {#if p.p25[hoverK] !== null}
          <div class="row"><i class="band-key"></i><strong>{Math.round(p.p25[hoverK]!)}–{Math.round(p.p75[hoverK]!)}%</strong><span>Middle 50%</span></div>
        {/if}
      </div>
    {/if}
  {:else if width}
    <div class="empty">No data for {DAYS_LONG[dow]}s yet.</div>
  {/if}
</div>

<div class="legend">
  {#if isToday}<span><i style:background="var(--text-primary)"></i>{dayName}</span>{/if}
  <span><i style:background="var(--text-secondary)"></i>Typical {DAYS_LONG[dow]}</span>
  {#if hasBand}<span><i class="band" style:background="color-mix(in srgb, var(--text-secondary) 22%, transparent)"></i>Middle 50% of days</span>{/if}
</div>

<style>
  .head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px 16px; }
  .head .seg button { padding: 4px 9px; position: relative; }
  .today-dot { position: absolute; top: 3px; right: 3px; width: 4px; height: 4px; border-radius: 50%; background: var(--series-1); }
  .insight { margin: 10px 0 0; font-size: 13px; }
  .chart { position: relative; height: 260px; margin-top: 10px; }
  svg { display: block; overflow: visible; touch-action: pan-y; }
  svg:focus { outline: none; }
  svg:focus-visible { outline: 2px solid var(--series-1); outline-offset: 4px; border-radius: 4px; }
  .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .today { stroke: var(--text-primary); }
  .mean { stroke: var(--text-secondary); }
  .band { fill: var(--text-secondary); fill-opacity: 0.16; }
  .crosshair { stroke: var(--axis); stroke-width: 1; }
  .dot { stroke: var(--surface-1); stroke-width: 2; }
  .dot.now { fill: var(--text-primary); }
  .dot.mean { fill: var(--text-secondary); }
  .band-key { height: 8px !important; border-radius: 2px !important; background: color-mix(in srgb, var(--text-secondary) 22%, transparent); }
  .empty { height: 100%; display: grid; place-items: center; color: var(--text-secondary); font-size: 13px; }
</style>
