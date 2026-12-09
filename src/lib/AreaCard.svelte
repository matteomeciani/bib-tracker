<script lang="ts">
  import { line, curveMonotoneX } from 'd3-shape'
  import type { Area, Latest } from './data'
  import Gauge from './Gauge.svelte'
  import { seriesColor, statusOf } from './status'
  import { fmtTime, minutesLabel } from './time'

  let { area, latest, spark, stale }: {
    area: Area
    latest: Latest
    /** today's readings, x = Berlin minutes since midnight */
    spark: { x: number; v: number }[]
    stale: boolean
  } = $props()

  const r = $derived(latest.reading)
  const st = $derived(statusOf(r.status))
  const free = $derived(Math.max(0, Math.round(r.seats * (1 - r.pct / 100))))

  let w = $state(0)
  const h = 30, pad = 5
  const sparkPath = $derived.by(() => {
    if (spark.length < 2 || !w) return null
    const x0 = spark[0].x, x1 = spark[spark.length - 1].x
    const sx = (x: number) => pad + ((x - x0) / Math.max(1, x1 - x0)) * (w - 2 * pad)
    let lo = Infinity, hi = -Infinity
    for (const p of spark) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v) }
    if (hi - lo < 20) { const c = (hi + lo) / 2; lo = c - 10; hi = c + 10 }
    const sy = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad)
    const last = spark[spark.length - 1]
    return {
      d: line<{ x: number; v: number }>().x(p => sx(p.x)).y(p => sy(p.v)).curve(curveMonotoneX)(spark),
      end: [sx(last.x), sy(last.v)],
      from: spark[0].x,
    }
  })
</script>

<article class="card">
  <header>
    <div class="eyebrow"><i style:background={seriesColor(area.slot)}></i>{area.kind}</div>
    <div class="name" title={area.name}>{area.short}</div>
  </header>

  <Gauge pct={r.pct} color={stale ? 'var(--axis)' : st.color} label="{area.name}: {r.pct}% occupied" />

  <div class="seats"><strong>≈ {free}</strong> of {r.seats} seats free</div>

  <div class="meta">
    <span class="status" style:--c={st.color}><span class="dot"></span>{st.label}</span>
    {#if latest.trend !== null}
      {@const d = latest.trend}
      <span class="trend" class:up={d >= 2} class:down={d <= -2} title="Change over the last ~30 min">
        {#if Math.abs(d) < 2}Steady{:else}{d > 0 ? '▲' : '▼'} {Math.abs(d)} pts{/if}
      </span>
    {/if}
  </div>

  <div class="spark" bind:clientWidth={w}>
    {#if sparkPath}
      <svg width={w} height={h} aria-hidden="true">
        <path d={sparkPath.d} class="sline" />
        <circle cx={sparkPath.end[0]} cy={sparkPath.end[1]} r="4" fill={seriesColor(area.slot)} />
      </svg>
      <div class="spark-cap"><span>{minutesLabel(sparkPath.from)}</span><span>{fmtTime.format(latest.t)}</span></div>
    {/if}
  </div>

</article>

<style>
  .card {
    position: relative;
    display: flex; flex-direction: column; align-items: center; text-align: center;
    padding: 18px 16px 14px;
    background: var(--surface-1); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow);
    transition: background-color 0.3s, border-color 0.3s, transform 0.25s var(--ease);
  }
  .card:hover { transform: translateY(-2px); }
  header { width: 100%; min-width: 0; }
  .eyebrow { display: flex; justify-content: center; align-items: center; gap: 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-secondary); }
  .eyebrow i { width: 12px; height: 3px; border-radius: 2px; flex: none; }
  .name { font-size: 15px; font-weight: 600; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .seats { font-size: 13px; color: var(--text-secondary); }
  .seats strong { color: var(--text-primary); font-weight: 600; }
  .meta { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px 10px; margin-top: 10px; }
  .status {
    display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500;
    padding: 3px 10px; border-radius: 999px; background: color-mix(in srgb, var(--c) 14%, transparent);
  }
  .status .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  .trend { font-size: 12px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .trend.up { color: var(--up-bad); }
  .trend.down { color: var(--up-good); }
  .spark { width: 100%; margin-top: 10px; min-height: 30px; }
  .spark svg { display: block; }
  .sline { fill: none; stroke: var(--axis); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .spark circle { stroke: var(--surface-1); stroke-width: 2; }
  .spark-cap { display: flex; justify-content: space-between; font-size: 10px; color: var(--text-secondary); padding: 0 2px; font-variant-numeric: tabular-nums; }
  @media (max-width: 600px) {
    .card { padding: 14px 10px 12px; }
    .name { white-space: normal; min-height: 2.6em; line-height: 1.3; }
    .seats { font-size: 12px; }
    .status { font-size: 11px; padding: 3px 8px; }
  }
</style>
