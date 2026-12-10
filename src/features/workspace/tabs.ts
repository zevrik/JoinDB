export const TABS = [
  { id: 'schema', label: 'Schema' },
  { id: 'data', label: 'Data' },
  { id: 'queries', label: 'Queries' },
  { id: 'compare', label: 'Compare' },
  { id: 'optimize', label: 'Optimize' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'normalize', label: 'Normalize' },
] as const

export type TabId = (typeof TABS)[number]['id']

export const DEFAULT_TAB: TabId = 'schema'

/** The tab named in the URL, or the default for a missing or unknown one. */
export function tabFromParam(value: string | null): TabId {
  return TABS.find((tab) => tab.id === value)?.id ?? DEFAULT_TAB
}
