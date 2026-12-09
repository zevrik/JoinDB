import { createDataWorkerClient, type DataJobRunner } from '../../workers/dataWorkerClient'

let runner: DataJobRunner | null = null

/** One worker for the whole app, created the first time Data Forge needs it. */
export function getDataRunner(): DataJobRunner {
  runner ??= createDataWorkerClient()
  return runner
}
