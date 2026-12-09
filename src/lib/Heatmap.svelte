<script lang="ts">
  import { weekHourGrid, type Snapshot } from './data'
  import { DAYS, DAYS_LONG } from './time'

  let { snaps, ids }: { snaps: readonly Snapshot[]; ids: readonly string[] } = $props()

  const STEPS = 13
  const grid = $derived(weekHourGrid(snaps, ids))
  const step = (v: number) => Math.min(STEPS - 1, Math.floor((v / 100) * STEPS))

  let box: HTMLDivElement | undefined = $state()
  let tip = $state<{ x: number; y: number; value: string; sub: string } | null>(null)

  function show(e: Event, d: number, h: number) {
    const v = grid.mean[d][h]
    if (v === null || !box) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), b = box.getBoundingClientRect()
    tip = {
      x: Math.min(b.width - 90, Math.max(90, r.left - b.left + r.width / 2)),
      y: r.top - b.top,
      value: `${Math.round(v)}%`,
      sub: `${DAYS_LONG[d]} ${h}:00–${h + 1}:00 · ${grid.n[d][h]} samples`,
    }
  }
</script>

{#if grid.hours.length}
  <div class="wrap" bind:this={box}>
    <div class="heat" style:--cols={grid.hours.length} role="grid" aria-label="Mean occupancy by weekday and hour">
      <span></span>
      {#each grid.hours as h}<span class="hh">{h % 3 === 0 ? h : ''}</span>{/each}
      {#each DAYS as day, d}
        <span class="dd">{day}</span>
        {#each grid.hours as h}
          {@const v = grid.mean[d][h]}
          {#if v === null}
            <span class="cell" title="{DAYS_LONG[d]} {h}:00, no data"></span>
          {:else}
            <span
              class="cell"
              role="gridcell"
              tabindex="0"
              aria-label="{DAYS_LONG[d]} {h}:00: {Math.round(v)}%"
              style:background="var(--seq-{step(v)})"
              onpointerenter={e => show(e, d, h)}
              onfocus={e => show(e, d, h)}
              onpointerleave={() => (tip = null)}
              onblur={() => (tip = null)}
            ></span>
          {/if}
        {/each}
      {/each}
    </div>
    {#if tip}
      <div class="tip" style:left="{tip.x}px" style:top="{tip.y - 6}px" style:transform="translate(-50%, -100%)">
        <div class="row"><strong>{tip.value}</strong></div>
        <div class="title">{tip.sub}</div>
      </div>
    {/if}
  </div>
  <div class="scale">
    <span>0%</span>
    <div class="bar">{#each Array(STEPS) as _, i}<i style:background="var(--seq-{i})"></i>{/each}</div>
    <span>100%</span>
  </div>
  <details class="table-view">
    <summary>Table view</summary>
    <div class="scroll-x">
      <table class="datatable">
        <thead><tr><th>Hour</th>{#each DAYS as d}<th>{d}</th>{/each}</tr></thead>
        <tbody>
          {#each grid.hours as h}
            <tr><th>{h}:00</th>{#each DAYS as _, d}{@const v = grid.mean[d][h]}<td>{v === null ? '–' : `${Math.round(v)}%`}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    </div>
  </details>
{:else}
  <p class="sub empty">No data in this range yet.</p>
{/if}

<style>
  .wrap { position: relative; margin-top: 14px; }
  .heat { display: grid; grid-template-columns: 34px repeat(var(--cols), minmax(0, 1fr)); gap: 3px; }
  .hh, .dd { font-size: 11px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .hh { padding-bottom: 2px; }
  .dd { align-self: center; }
  .cell {
    height: 28px; border-radius: 5px; background: var(--empty);
    transition: background-color 0.45s var(--ease), transform 0.15s;
  }
  .cell[tabindex]:hover, .cell[tabindex]:focus-visible { outline: 2px solid var(--text-primary); outline-offset: -2px; }
  .tip .title { margin: 0; }
  .scale { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--text-secondary); margin: 12px 0 0 37px; }
  .bar { display: flex; height: 8px; width: 160px; border-radius: 4px; overflow: hidden; }
  .bar i { flex: 1; }
  .empty { padding: 32px 0; }
  @media (max-width: 600px) { .cell { height: 22px; border-radius: 4px; } }
</style>
