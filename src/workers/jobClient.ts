/** What every worker in this folder answers: the request id, then a result or an error. */
export type JobResponse<R> =
  | { id: number; ok: true; result: R }
  | { id: number; ok: false; message: string; line?: number | null }

export class SupersededError extends Error {
  constructor() {
    super('A newer job replaced this one.')
    this.name = 'SupersededError'
  }
}

/** A job the worker reported as failed, e.g. a SQL error, with the line when it is known. */
export class JobError extends Error {
  readonly line: number | null
  constructor(message: string, line: number | null = null) {
    super(message)
    this.name = 'JobError'
    this.line = line
  }
}

export type JobClient<P, R> = {
  /** Runs a job. Starting another one first rejects this one with a `SupersededError`. */
  run: (payload: P) => Promise<R>
  dispose: () => void
}

type Pending<R> = { id: number; resolve: (result: R) => void; reject: (error: Error) => void }

/**
 * Runs jobs in a Web Worker, one at a time. A job runs to completion inside the worker, so a newer
 * job cancels the running one by terminating the worker and starting a fresh one.
 */
export function createJobClient<P extends object, R>(createWorker: () => Worker): JobClient<P, R> {
  let worker: Worker | null = null
  let pending: Pending<R> | null = null
  let nextId = 1

  const stop = () => {
    pending?.reject(new SupersededError())
    pending = null
    worker?.terminate()
    worker = null
  }

  const start = (): Worker => {
    const created = createWorker()
    created.addEventListener('message', (event: MessageEvent<JobResponse<R>>) => {
      const response = event.data
      if (!pending || pending.id !== response.id) return
      const { resolve, reject } = pending
      pending = null
      if (response.ok) resolve(response.result)
      else reject(new JobError(response.message, response.line ?? null))
    })
    created.addEventListener('error', (event) => {
      const failed = pending
      pending = null
      worker?.terminate()
      worker = null
      failed?.reject(new JobError(event.message || 'The worker crashed.'))
    })
    return created
  }

  return {
    run: (payload) => {
      if (pending) stop()
      worker ??= start()
      const id = nextId++
      const active = worker
      return new Promise<R>((resolve, reject) => {
        pending = { id, resolve, reject }
        active.postMessage({ ...payload, id })
      })
    },
    dispose: stop,
  }
}
