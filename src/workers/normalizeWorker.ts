import type { NormalizeJobRequest, NormalizeJobResponse } from './normalizeProtocol'
import { runNormalizeJob } from './runNormalizeJob'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<NormalizeJobRequest>) => void,
  ) => void
  postMessage: (message: NormalizeJobResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  scope.postMessage(runNormalizeJob(event.data))
})
