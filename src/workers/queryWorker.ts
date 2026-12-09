import type { QueryJobRequest, QueryJobResponse } from './queryProtocol'
import { runQueryJob } from './runQueryJob'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<QueryJobRequest>) => void,
  ) => void
  postMessage: (message: QueryJobResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  scope.postMessage(runQueryJob(event.data))
})
