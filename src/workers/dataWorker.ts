import type { DataJobRequest, DataJobResponse } from './dataProtocol'
import { runDataJob } from './runDataJob'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<DataJobRequest>) => void,
  ) => void
  postMessage: (message: DataJobResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  scope.postMessage(runDataJob(event.data))
})
