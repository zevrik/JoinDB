import type { CompareResponse, CompareWorkerRequest, ScaleResponse } from './compareProtocol'
import { runCompareJob, runScaleJob } from './runCompareJob'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<CompareWorkerRequest>) => void,
  ) => void
  postMessage: (message: CompareResponse | ScaleResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  const request = event.data
  scope.postMessage(request.kind === 'scale' ? runScaleJob(request) : runCompareJob(request))
})
