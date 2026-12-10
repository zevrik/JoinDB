import type { ExportRequest, ExportResponse } from './exportProtocol'
import { runExportJob } from './runExportJob'

/** The parts of a dedicated worker's global scope this file uses. */
type WorkerScope = {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<ExportRequest>) => void,
  ) => void
  postMessage: (message: ExportResponse) => void
}

const scope = self as unknown as WorkerScope

scope.addEventListener('message', (event) => {
  scope.postMessage(runExportJob(event.data))
})
