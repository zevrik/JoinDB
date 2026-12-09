/** One cell. Dates and timestamps are ISO strings, e.g. `2024-03-09` or `2024-03-09 14:05:00`. */
export type Value = string | number | boolean | null

/** `realistic` makes a few values popular and most of them rare. */
export type Skew = 'even' | 'realistic'

export const FAKE_PRESET_IDS = [
  'fullName',
  'firstName',
  'lastName',
  'email',
  'username',
  'phone',
  'city',
  'country',
  'company',
  'productName',
  'words',
  'sentence',
  'url',
] as const

export type FakePreset = (typeof FAKE_PRESET_IDS)[number]

/** How one column is filled. Foreign key columns always use `foreignKey`. */
export type GeneratorSpec =
  | { kind: 'sequence'; start: number }
  | { kind: 'number'; min: number; max: number; decimals: number; skew: Skew }
  | { kind: 'date'; from: string; to: string }
  | { kind: 'pick'; values: string[]; skew: Skew }
  | { kind: 'boolean' }
  | { kind: 'uuid' }
  | { kind: 'fake'; preset: FakePreset }
  | { kind: 'foreignKey'; skew: Skew }

export type GeneratorKind = GeneratorSpec['kind']

/**
 * Everything needed to regenerate a dataset, alongside the schema. This is what gets stored: never
 * the rows. Missing entries fall back to defaults, so stale or partial configs stay valid.
 */
export type DataConfig = {
  seed: number
  /** Rows per table, keyed by table id. */
  rowCounts: Record<string, number>
  /** Generator overrides, keyed by column id. */
  generators: Record<string, GeneratorSpec>
}

export type TableData = {
  tableId: string
  name: string
  requestedRowCount: number
  rowCount: number
  /** Column-oriented: one array of `rowCount` values per column id. */
  columns: Record<string, Value[]>
}

/** Tables in fill order: every table comes after the tables it references. */
export type Dataset = {
  tables: TableData[]
}

export type DataIssue = {
  severity: 'error' | 'warning'
  message: string
  tableId: string
  columnId?: string
}

export const MIN_ROWS = 10
export const MAX_ROWS = 1_000_000
export const DEFAULT_ROW_COUNT = 1000
export const MAX_SEED = 0xffff_ffff
