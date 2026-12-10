import { runTxJob } from './runTxJob'
import type { TxJobRequest, TxJobResponse } from './txProtocol'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (type: 'message', listener: (event: MessageEvent<TxJobRequest>) => void) => void
  postMessage: (message: TxJobResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  scope.postMessage(runTxJob(event.data))
})
