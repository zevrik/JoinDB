import type { OptimizeRequest, OptimizeResponse } from './optimizeProtocol'
import { runOptimizeJob } from './runOptimizeJob'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<OptimizeRequest>) => void,
  ) => void
  postMessage: (message: OptimizeResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  scope.postMessage(runOptimizeJob(event.data))
})
