<script lang="ts">
  import { Tween } from 'svelte/motion'
  import { cubicOut } from 'svelte/easing'
  import { dur } from './motion'

  let { pct, color, label }: { pct: number; color: string; label: string } = $props()

  const value = Tween.of(() => pct, { duration: dur(900), easing: cubicOut })

  // 270° arc opening at the bottom
  const cx = 100, cy = 96, r = 78, w = 14, start = 135, sweep = 270
  const polar = (rad: number, deg: number) => {
    const a = (deg * Math.PI) / 180
    return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)].map(n => +n.toFixed(2))
  }
  const [x0, y0] = polar(r, start)
  const [x1, y1] = polar(r, start + sweep)
  const arc = `M${x0} ${y0} A${r} ${r} 0 1 1 ${x1} ${y1}`
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const deg = start + (sweep * i) / 10, major = i % 5 === 0
    const [a, b] = polar(r - w / 2 - 5, deg), [c, d] = polar(r - w / 2 - (major ? 13 : 9), deg)
    return { a, b, c, d, major }
  })
</script>

<svg class="gauge" viewBox="0 0 200 172" role="img" aria-label={label}>
  <path d={arc} class="track" style:stroke="color-mix(in srgb, {color} 18%, var(--surface-2))" />
  <path d={arc} class="fill" pathLength="100" stroke-dasharray="{value.current} 100" style:stroke={color} stroke-opacity={value.current > 0.5 ? 1 : 0} />
  <g class="ticks">
    {#each ticks as t}
      <line x1={t.a} y1={t.b} x2={t.c} y2={t.d} class:major={t.major} />
    {/each}
  </g>
  <text x={cx} y={cy + 8} class="pct">{Math.round(value.current)}<tspan class="unit" dx="1">%</tspan></text>
  <text x={cx} y={cy + 30} class="cap">occupied</text>
  <text x={x0} y={y0 + 21} class="end">0</text>
  <text x={x1} y={y1 + 21} class="end">100</text>
</svg>

<style>
  .gauge { width: 100%; max-width: 190px; display: block; margin: 8px auto 4px; }
  .track, .fill { fill: none; stroke-width: 14; stroke-linecap: round; }
  .track { transition: stroke 0.6s; }
  .fill { transition: stroke 0.6s; }
  .ticks line { stroke: var(--axis); stroke-width: 1.5; stroke-linecap: round; }
  .ticks line.major { stroke: var(--text-secondary); stroke-width: 2; }
  text { text-anchor: middle; fill: var(--text-primary); }
  .pct { font-size: 40px; font-weight: 650; letter-spacing: -0.02em; }
  .unit { font-size: 20px; font-weight: 500; fill: var(--text-secondary); }
  .cap { font-size: 12px; fill: var(--text-secondary); }
  .end { font-size: 11px; fill: var(--text-secondary); }
</style>
