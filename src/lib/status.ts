export const STATUS: Record<string, { label: string; color: string }> = {
  gruen: { label: 'Low occupancy', color: 'var(--good)' },
  gelb: { label: 'Moderate', color: 'var(--warning)' },
  rot: { label: 'Nearly full', color: 'var(--critical)' },
}

export const statusOf = (s: string) => STATUS[s] ?? { label: s || 'Unknown', color: 'var(--axis)' }

export const seriesColor = (slot: number) => (slot < 8 ? `var(--series-${slot + 1})` : 'var(--text-secondary)')
