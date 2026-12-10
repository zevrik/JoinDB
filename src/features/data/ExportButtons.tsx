import { useState } from 'react'
import { Button } from '../../components/Button'
import type { DataConfig } from '../../engine/data/types'
import type { Schema, Table } from '../../engine/schema/types'
import { SupersededError } from '../../workers/jobClient'
import styles from './ExportButtons.module.css'
import { exportData } from './exportRunner'

type ExportButtonsProps = {
  schema: Schema
  config: DataConfig
  /** Names the SQL file. */
  name: string
  /** Offers this table as CSV too. */
  table?: Table | null
}

/** Downloads the generated rows: every table as SQL inserts, or one table as CSV. */
export function ExportButtons({ schema, config, name, table = null }: ExportButtonsProps) {
  const [busy, setBusy] = useState<'sql' | 'csv' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (kind: 'sql' | 'csv') => {
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'sql') await exportData(schema, config, { kind: 'sql' }, name)
      else if (table)
        await exportData(schema, config, { kind: 'csv', tableId: table.id }, table.name)
    } catch (caught) {
      if (caught instanceof SupersededError) return
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy((current) => (current === kind ? null : current))
    }
  }

  return (
    <div className={styles.exports}>
      <div className={styles.buttons} role="group" aria-label="Export data">
        <Button
          variant="secondary"
          disabled={busy !== null || schema.tables.length === 0}
          onClick={() => void run('sql')}
        >
          {busy === 'sql' ? 'Exporting…' : 'Export SQL inserts'}
        </Button>
        {table && (
          <Button variant="secondary" disabled={busy !== null} onClick={() => void run('csv')}>
            {busy === 'csv' ? 'Exporting…' : `Export ${table.name} as CSV`}
          </Button>
        )}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
