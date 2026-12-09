<script lang="ts">
  import { onMount } from 'svelte'
  import { flip } from 'svelte/animate'
  import { fade, scale } from 'svelte/transition'
  import { cubicOut } from 'svelte/easing'
  import { bisect, latestByArea, parseCSV, type Dataset } from './lib/data'
  import { dur } from './lib/motion'
  import { loadPrefs, savePrefs, type Theme } from './lib/prefs'
  import { seriesColor } from './lib/status'
  import { berlinDate, fmtDateTime, fmtTime } from './lib/time'
  import AreaCard from './lib/AreaCard.svelte'
  import Heatmap from './lib/Heatmap.svelte'
  import Timeline from './lib/Timeline.svelte'
  import TypicalDay from './lib/TypicalDay.svelte'

  const CSV_URL = `${import.meta.env.BASE_URL}occupancy.csv`
  const SOURCE = 'https://www.bib.uni-mannheim.de/standorte/freie-sitzplaetze/'
  const POLL_MS = 5 * 60e3
  const LIVE_MIN = 30
  const STALE_MIN = 180
  const RANGES = [{ v: 1, label: '24 h' }, { v: 7, label: '7 days' }, { v: 30, label: '30 days' }, { v: 0, label: 'All' }]

  let data = $state.raw<Dataset | null>(null)
  let error = $state<string | null>(null)
  let now = $state(Date.now())
  const prefs = $state(loadPrefs())

  $effect(() => savePrefs($state.snapshot(prefs)))
  $effect(() => {
    if (prefs.theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = prefs.theme
  })

  let lastText = ''
  async function refresh() {
    try {
      const res = await fetch(CSV_URL, { cache: 'no-cache' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      if (text !== lastText) {
        const parsed = parseCSV(text)
        if (!parsed.snaps.length) throw new Error('no rows yet')
        data = parsed
        lastText = text
      }
      error = null
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
    now = Date.now()
  }

  onMount(() => {
    refresh()
    const poll = setInterval(refresh, POLL_MS)
    const tick = setInterval(() => (now = Date.now()), 30e3)
    const onVis = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(poll); clearInterval(tick); document.removeEventListener('visibilitychange', onVis) }
  })

  const areas = $derived(data?.areas ?? [])
  const selected = $derived(areas.filter(a => !prefs.areas || prefs.areas.includes(a.id)))
  const ids = $derived(selected.map(a => a.id))
  const snaps = $derived(data?.snaps ?? [])
  const lastT = $derived(snaps.at(-1)?.t ?? 0)
  const ageMin = $derived(Math.max(0, Math.round((now - lastT) / 60e3)))
  const collectedT = $derived(snaps.at(-1)?.scraped ?? 0)
  const collectedMin = $derived(Math.max(0, Math.floor((now - collectedT) / 60e3)))
  const latest = $derived(latestByArea(snaps, areas))
  const cards = $derived(selected.flatMap(a => {
    const l = latest.get(a.id)
    return l ? [{ a, l }] : []
  }))
  const rangeSnaps = $derived(prefs.range ? snaps.slice(bisect(snaps, lastT - prefs.range * 864e5)) : snaps)

  const sparks = $derived.by(() => {
    const out = new Map<string, { x: number; v: number }[]>()
    const lastDate = snaps.at(-1)?.date
    let i = snaps.length
    while (i > 0 && snaps[i - 1].date === lastDate) i--
    for (const a of areas) out.set(a.id, [])
    for (const s of snaps.slice(i)) for (const [id, r] of s.byArea) out.get(id)?.push({ x: s.min, v: r.pct })
    return out
  })

  const combinedPct = $derived.by(() => {
    let seats = 0, occ = 0
    for (const a of selected) {
      const l = latest.get(a.id)
      if (!l) continue
      seats += l.reading.seats
      occ += l.reading.seats * l.reading.pct
    }
    return seats ? Math.round(occ / seats) : null
  })

  function toggle(id: string) {
    const cur = prefs.areas ?? areas.map(a => a.id)
    const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]
    prefs.areas = next.length === areas.length && areas.every(a => next.includes(a.id)) ? null : next
  }

  function ago(min: number) {
    if (min < 1) return 'just now'
    if (min < 60) return `${min} min ago`
    if (min < 48 * 60) return `${Math.round(min / 60)} h ago`
    return `${Math.round(min / 1440)} days ago`
  }

  const THEMES: Theme[] = ['system', 'light', 'dark']
  const nextTheme = () => (prefs.theme = THEMES[(THEMES.indexOf(prefs.theme) + 1) % 3])
</script>

<main>
  <header class="top">
    <div>
      <h1>Uni Mannheim library occupancy</h1>
      <p class="sub">How full each library area is, now and over time</p>
    </div>
    <div class="top-actions">
      {#if data}
        <div
          class="live"
          class:stale={collectedMin > LIVE_MIN}
          title={error ? `Refresh failed: ${error}` : `Library's own timestamp: ${fmtTime.format(lastT)}. This page checks for new data every 5 minutes.`}
        >
          <span class="pulse"></span>
          {collectedMin > LIVE_MIN ? 'Last data collected' : 'Collected'} {collectedMin > 24 * 60 ? fmtDateTime.format(collectedT) : fmtTime.format(collectedT)} · {ago(collectedMin)}{#if error}<span class="warn">· offline</span>{/if}
        </div>
      {/if}
      <button class="icon-btn" onclick={nextTheme} aria-label="Theme: {prefs.theme}. Click to change." title="Theme: {prefs.theme}">
        {#if prefs.theme === 'light'}
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></svg>
        {:else if prefs.theme === 'dark'}
          <svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" class="solid" /></svg>
        {:else}
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" class="solid" /></svg>
        {/if}
      </button>
    </div>
  </header>

  {#if !data}
    <p class="sub loading">{error ? `Could not load data (${error}).` : 'Loading…'}</p>
  {:else}
    <nav class="toolbar" aria-label="Libraries">
      <span class="toolbar-label">Libraries</span>
      <div class="chips">
        <button class="chip all" aria-pressed={!prefs.areas} onclick={() => (prefs.areas = null)}>All</button>
        {#each areas as a (a.id)}
          <button
            class="chip"
            aria-pressed={ids.includes(a.id)}
            title="{a.name} (double-click to show only this one)"
            onclick={() => toggle(a.id)}
            ondblclick={() => (prefs.areas = [a.id])}
          ><i style:background={seriesColor(a.slot)}></i>{a.short}</button>
        {/each}
      </div>
    </nav>

    {#if !selected.length}
      <p class="sub loading" in:fade>No library selected. Pick one above.</p>
    {:else}
      <section>
        <div class="section-head">
          <h2>{ageMin > STALE_MIN ? `Last reading, ${fmtDateTime.format(lastT)}` : 'Right now'}</h2>
          {#if combinedPct !== null && selected.length > 1}
            <span class="combined">{combinedPct}% occupied {selected.length === areas.length ? 'across all libraries' : `across ${selected.length} libraries`}</span>
          {/if}
        </div>
        <div class="cards">
          {#each cards as { a, l } (a.id)}
            <div animate:flip={{ duration: dur(450), easing: cubicOut }} in:scale={{ start: 0.92, duration: dur(300) }} out:fade={{ duration: dur(150) }}>
              <AreaCard area={a} latest={l} spark={sparks.get(a.id) ?? []} stale={(now - l.t) / 60e3 > STALE_MIN} />
            </div>
          {/each}
        </div>
      </section>

      <section>
        <div class="section-head"><h2>Typical day</h2></div>
        <div class="panel">
          <TypicalDay {snaps} {ids} live={snaps.at(-1)?.date === berlinDate(now)} />
        </div>
      </section>

      <section>
        <div class="section-head">
          <h2>History</h2>
          <div class="filters">
            <div class="seg" role="group" aria-label="Time range">
              {#each RANGES as r}
                <button aria-pressed={prefs.range === r.v} onclick={() => (prefs.range = r.v)}>{r.label}</button>
              {/each}
            </div>
            {#if selected.length > 1}
              <div class="seg" role="group" aria-label="Lines">
                <button aria-pressed={!prefs.combined} onclick={() => (prefs.combined = false)}>Per library</button>
                <button aria-pressed={prefs.combined} onclick={() => (prefs.combined = true)}>Combined</button>
              </div>
            {/if}
          </div>
        </div>
        <div class="panel">
          <h3>Occupancy over time</h3>
          <p class="sub">Share of seats occupied{prefs.combined && selected.length > 1 ? ', seat-weighted across the selected libraries' : ''}</p>
          <Timeline {snaps} areas={selected} rangeDays={prefs.range} combined={prefs.combined} />
        </div>
        <div class="panel">
          <h3>Weekly pattern</h3>
          <p class="sub">Mean occupancy by weekday and hour, {selected.length === 1 ? selected[0].short : 'seat-weighted across the selected libraries'}</p>
          <Heatmap snaps={rangeSnaps} {ids} />
        </div>
      </section>
    {/if}

    <footer>
      {snaps.length.toLocaleString('en')} readings since {fmtDateTime.format(snaps[0].t)}.
      Values are the library's WLAN-based estimates, not headcounts.
      Source: <a href={SOURCE}>Universitätsbibliothek Mannheim</a> ·
      <a href={CSV_URL} download>Download CSV</a>
    </footer>
  {/if}
</main>

<style>
  main { max-width: 1240px; margin: 0 auto; padding: 36px 24px 48px; }
  .top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 12px 24px; margin-bottom: 20px; }
  h1 { font-size: 26px; font-weight: 650; letter-spacing: -0.015em; margin: 0 0 4px; }
  .top-actions { display: flex; align-items: center; gap: 8px; }
  .live {
    display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; height: 36px;
    font-size: 13px; padding: 0 12px; border-radius: 999px;
    background: var(--surface-1); border: 1px solid var(--border); box-shadow: var(--shadow);
  }
  .live .pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--good); animation: pulse 2s infinite; }
  .live.stale .pulse { background: var(--axis); animation: none; }
  .live .warn { color: var(--up-bad); }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--good) 50%, transparent); }
    70% { box-shadow: 0 0 0 7px transparent; }
    100% { box-shadow: 0 0 0 0 transparent; }
  }
  .icon-btn {
    width: 36px; height: 36px; display: grid; place-items: center; cursor: pointer;
    border-radius: 999px; border: 1px solid var(--border); background: var(--surface-1); box-shadow: var(--shadow);
    transition: transform 0.2s var(--ease);
  }
  .icon-btn:hover { transform: rotate(-12deg); }
  .icon-btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
  .icon-btn svg .solid { fill: currentColor; stroke: none; }

  .toolbar {
    position: sticky; top: 0; z-index: 20;
    display: flex; align-items: center; gap: 12px;
    margin: 0 -24px 8px; padding: 10px 24px;
    background: var(--toolbar); backdrop-filter: saturate(1.6) blur(14px); -webkit-backdrop-filter: saturate(1.6) blur(14px);
    border-bottom: 1px solid var(--border);
  }
  .toolbar-label { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-secondary); flex: none; }
  .chips { display: flex; min-width: 0; gap: 6px; overflow-x: auto; scrollbar-width: none; padding: 2px; }
  .chip {
    display: inline-flex; align-items: center; gap: 7px; flex: none;
    font-size: 13px; padding: 6px 12px; border-radius: 999px; cursor: pointer; user-select: none;
    border: 1px solid var(--border); background: var(--surface-1); color: var(--text-secondary);
    transition: background-color 0.2s, color 0.2s, border-color 0.2s, opacity 0.2s;
  }
  .chip i { width: 9px; height: 9px; border-radius: 50%; transition: transform 0.25s var(--ease), opacity 0.2s; }
  .chip[aria-pressed="false"] i { transform: scale(0.6); opacity: 0.45; }
  .chip[aria-pressed="true"] { color: var(--text-primary); font-weight: 600; border-color: color-mix(in srgb, var(--text-primary) 30%, transparent); }
  .chip:hover { color: var(--text-primary); }
  .chip.all[aria-pressed="true"] { background: var(--text-primary); color: var(--surface-1); border-color: transparent; }

  section { margin-top: 28px; }
  .section-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin: 0 0 12px; min-height: 34px; }
  h2 { font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-secondary); margin: 0; }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; }
  section > .panel + .panel { margin-top: var(--gap); }

  .combined { font-size: 13px; color: var(--text-secondary); }

  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: var(--gap); padding-top: 8px; }
  .cards > div { display: grid; }

  .loading { padding: 48px 0; text-align: center; }
  footer { margin-top: 36px; font-size: 12px; color: var(--text-secondary); line-height: 1.7; }

  @media (max-width: 600px) {
    main { padding: 24px 14px 36px; }
    h1 { font-size: 22px; }
    .toolbar { margin: 0 -14px 8px; padding: 8px 14px; }
    .toolbar-label { display: none; }
    .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  }
</style>
