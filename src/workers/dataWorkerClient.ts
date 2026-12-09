import type { DataConfig } from '../engine/data/types'
import type { Schema } from '../engine/schema/types'
import type { DataJobRequest, DataJobResponse, DataJobResult } from './dataProtocol'

export type DataJobRunner = {
  /** Runs a job. Starting another one first rejects this one with a `SupersededError`. */
  run: (schema: Schema, config: DataConfig, previewRows: number) => Promise<DataJobResult>
  dispose: () => void
}

export class SupersededError extends Error {
  constructor() {
    super('A newer data job replaced this one.')
    this.name = 'SupersededError'
  }
}

type Pending = {
  id: number
  resolve: (result: DataJobResult) => void
  reject: (error: Error) => void
}

/**
 * Runs data jobs in a Web Worker. A job runs to completion inside the worker, so a newer job
 * cancels the running one by terminating the worker and starting a fresh one.
 */
export function createDataWorkerClient(): DataJobRunner {
  let worker: Worker | null = null
  let pending: Pending | null = null
  let nextId = 1

  const startWorker = (): Worker => {
    const created = new Worker(new URL('./dataWorker.ts', import.meta.url), { type: 'module' })
    created.addEventListener('message', (event: MessageEvent<DataJobResponse>) => {
      const response = event.data
      if (!pending || pending.id !== response.id) return
      const { resolve, reject } = pending
      pending = null
      if (response.ok) resolve(response.result)
      else reject(new Error(response.message))
    })
    created.addEventListener('error', (event) => {
      const failed = pending
      pending = null
      worker?.terminate()
      worker = null
      failed?.reject(new Error(event.message || 'The data worker crashed.'))
    })
    return created
  }

  return {
    run: (schema, config, previewRows) => {
      if (pending) {
        pending.reject(new SupersededError())
        pending = null
        worker?.terminate()
        worker = null
      }
      worker ??= startWorker()
      const request: DataJobRequest = { id: nextId++, schema, config, previewRows }
      const active = worker
      return new Promise<DataJobResult>((resolve, reject) => {
        pending = { id: request.id, resolve, reject }
        active.postMessage(request)
      })
    },
    dispose: () => {
      pending?.reject(new SupersededError())
      pending = null
      worker?.terminate()
      worker = null
    },
  }
}
