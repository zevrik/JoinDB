import { orderByDependencies } from '../schema/generateSchemaSql'
import { sameIdentifier } from '../schema/identifiers'
import type { Column, Schema, Table } from '../schema/types'
import { typeAffinity } from './columnTypes'
import { resolveGenerator, resolveRowCount } from './defaults'
import { generateValues } from './generateValues'
import { emptyRecord, ownEntry } from './ownEntry'
import { createRandom, sampleDistinct, shuffle, type Random } from './random'
import type { DataConfig, DataIssue, Dataset, Skew, TableData, Value } from './types'
import { valueKey } from './valueKey'

export type GenerateResult = {
  dataset: Dataset
  /** Settings that could not be met, e.g. a UNIQUE column with too few possible values. */
  issues: DataIssue[]
}

/** How many times a duplicate composite key is re-drawn before the row is dropped. */
const MAX_KEY_RETRIES = 20

/**
 * Fills every table from the seed. Pure and deterministic: the same schema and config always give
 * the same rows. Parent tables fill first, so every foreign key points at a real parent row.
 */
export function generateDataset(schema: Schema, config: DataConfig): GenerateResult {
  const issues: DataIssue[] = []
  const filled: TableData[] = []
  for (const table of orderByDependencies(schema.tables)) {
    filled.push(new TableFiller(table, schema, config, filled, issues).fill())
  }
  return { dataset: { tables: filled }, issues }
}

type ParentPool = { values: Value[] } | { problem: string }

class TableFiller {
  private readonly columns = emptyRecord<Value[]>()
  /**
   * Re-draws one foreign key value; used to escape duplicate composite keys. Kept beside its column
   * rather than looked up by id, so no user-supplied string ever picks the function to call.
   */
  private readonly redraws: { column: Column; draw: () => Value }[] = []
  private readonly primaryKey: Column[]
  private readonly table: Table
  private readonly schema: Schema
  private readonly config: DataConfig
  private readonly filled: readonly TableData[]
  private readonly issues: DataIssue[]

  constructor(
    table: Table,
    schema: Schema,
    config: DataConfig,
    filled: readonly TableData[],
    issues: DataIssue[],
  ) {
    this.table = table
    this.schema = schema
    this.config = config
    this.filled = filled
    this.issues = issues
    this.primaryKey = table.columns.filter((column) => column.primaryKey)
  }

  fill(): TableData {
    const { table } = this
    const requestedRowCount = resolveRowCount(this.config.rowCounts, table.id)
    let rowCount = this.capForUniqueForeignKeys(requestedRowCount)

    // Plain columns first, so a self-referencing key can point at this table's own ids.
    for (const column of table.columns) if (!column.references) this.fillPlain(column, rowCount)
    for (const column of table.columns) if (column.references) this.fillForeignKey(column, rowCount)

    if (this.primaryKey.length > 1) rowCount = this.dedupeCompositeKey(rowCount)

    return {
      tableId: table.id,
      name: table.name,
      requestedRowCount,
      rowCount,
      columns: this.columns,
    }
  }

  private isUnique(column: Column): boolean {
    return column.unique || (column.primaryKey && this.primaryKey.length === 1)
  }

  private label(column: Column): string {
    return `${this.table.name}.${column.name}`
  }

  private random(column: Column): Random {
    return createRandom(this.config.seed, this.table.name.toLowerCase(), column.name.toLowerCase())
  }

  private report(severity: DataIssue['severity'], message: string, column?: Column): void {
    this.issues.push({ severity, message, tableId: this.table.id, columnId: column?.id })
  }

  /** Each row of a unique foreign key needs its own parent, so there can't be more rows than parents. */
  private capForUniqueForeignKeys(requested: number): number {
    let rowCount = requested
    for (const column of this.table.columns) {
      const ref = column.references
      if (!ref || !this.isUnique(column) || sameIdentifier(ref.table, this.table.name)) continue
      const pool = this.parentPool(column)
      if ('values' in pool && pool.values.length < rowCount) {
        rowCount = pool.values.length
        this.report(
          'warning',
          `Made ${rowCount.toLocaleString('en-US')} of ${requested.toLocaleString('en-US')} rows: ${this.label(column)} is unique and ${ref.table} has only ${rowCount.toLocaleString('en-US')} rows.`,
          column,
        )
      }
    }
    return rowCount
  }

  private fillPlain(column: Column, rowCount: number): void {
    const spec = resolveGenerator(this.table, column, ownEntry(this.config.generators, column.id))
    if (spec.kind === 'foreignKey') return
    const result = generateValues(spec, {
      count: rowCount,
      random: this.random(column),
      unique: this.isUnique(column),
      affinity: typeAffinity(column.dataType),
    })
    this.columns[column.id] = result.values
    if (result.problem) this.report('warning', `${this.label(column)}: ${result.problem}`, column)
  }

  private fillForeignKey(column: Column, rowCount: number): void {
    const spec = resolveGenerator(this.table, column, ownEntry(this.config.generators, column.id))
    const skew: Skew = spec.kind === 'foreignKey' ? spec.skew : 'even'
    const random = this.random(column)
    const pool = this.parentPool(column)
    const values = 'values' in pool ? pool.values.filter((value) => value !== null) : []

    if (values.length === 0) {
      const reason = 'problem' in pool ? pool.problem : 'the referenced column has no values'
      this.columns[column.id] = Array.from({ length: rowCount }, () => null)
      const severity = column.notNull || column.primaryKey ? 'error' : 'warning'
      this.report(severity, `${this.label(column)} is left empty: ${reason}.`, column)
      return
    }

    if (this.isUnique(column) && values.length >= rowCount) {
      const indexes = sampleDistinct(random, values.length, rowCount)
      this.columns[column.id] = indexes.map((index) => values[index] ?? null)
      return
    }

    const draw = foreignKeyDraw(values, skew, random)
    this.columns[column.id] = Array.from({ length: rowCount }, draw)
    this.redraws.push({ column, draw })
  }

  /** The values a foreign key may take: the referenced column of an already filled table. */
  private parentPool(column: Column): ParentPool {
    const ref = column.references
    if (!ref) return { problem: 'it is not a foreign key' }
    const parentTable = this.schema.tables.find((table) => sameIdentifier(table.name, ref.table))
    if (!parentTable) return { problem: `table ${ref.table} does not exist` }
    const target = parentTable.columns.find((other) => sameIdentifier(other.name, ref.column))
    if (!target) return { problem: `column ${ref.table}.${ref.column} does not exist` }

    if (parentTable.id === this.table.id) {
      const own = this.columns[target.id]
      return own ? { values: own } : { problem: `${ref.column} is filled after it` }
    }
    const parentData = this.filled.find((data) => data.tableId === parentTable.id)
    if (!parentData)
      return { problem: `${ref.table} is filled later (the foreign keys form a loop)` }
    return { values: parentData.columns[target.id] ?? [] }
  }

  /**
   * Random foreign keys can repeat a composite key such as (order_id, product_id). Duplicates are
   * re-drawn a few times, then dropped. Returns the new row count.
   */
  private dedupeCompositeKey(rowCount: number): number {
    const keyColumns = this.primaryKey.map((column) => this.columns[column.id] ?? [])
    const redraws = this.redraws.flatMap(({ column, draw }) => {
      const values = this.primaryKey.includes(column) ? this.columns[column.id] : undefined
      return values ? [{ draw, values }] : []
    })
    const keyOf = (row: number) =>
      keyColumns.map((values) => valueKey(values[row] ?? null)).join('\u0001')

    const seen = new Set<string>()
    const keep: boolean[] = []
    for (let row = 0; row < rowCount; row += 1) {
      let key = keyOf(row)
      for (
        let attempt = 0;
        seen.has(key) && attempt < MAX_KEY_RETRIES && redraws.length > 0;
        attempt += 1
      ) {
        for (const { draw, values } of redraws) values[row] = draw()
        key = keyOf(row)
      }
      const fresh = !seen.has(key)
      if (fresh) seen.add(key)
      keep.push(fresh)
    }

    const kept = seen.size
    if (kept === rowCount) return rowCount
    for (const [id, values] of Object.entries(this.columns)) {
      this.columns[id] = values.filter((_, row) => keep[row])
    }
    const names = this.primaryKey.map((column) => column.name).join(', ')
    this.report(
      'warning',
      `Made ${kept.toLocaleString('en-US')} of ${rowCount.toLocaleString('en-US')} rows: ${this.table.name} ran out of unique (${names}) combinations.`,
    )
    return kept
  }
}

function foreignKeyDraw(values: readonly Value[], skew: Skew, random: Random): () => Value {
  const size = values.length
  if (skew === 'even') return () => values[random.int(0, size - 1)] ?? null
  // Popularity is shuffled, so the popular parents are random rows, not simply the first ids.
  const byPopularity = shuffle(
    random,
    Array.from({ length: size }, (_, i) => i),
  )
  return () => values[byPopularity[random.index(size, 'realistic')] ?? 0] ?? null
}
