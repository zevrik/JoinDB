import { Button } from '../../components/Button'
import { shareProject } from './projectActions'
import { projectStore, useProjectStore } from './projectStore'
import { ShareDialog } from './ShareDialog'

/** The header's main action: freeze the workspace under a link and show it. */
export function ShareButton({ uid }: { uid: string }) {
  const task = useProjectStore((s) => s.task)
  const shareUrl = useProjectStore((s) => s.shareUrl)
  return (
    <>
      <Button disabled={task !== null} onClick={() => void shareProject(uid)}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 10V2M5 5l3-3 3 3M3 9v4h10V9" />
        </svg>
        {task === 'sharing' ? 'Sharing…' : 'Share'}
      </Button>
      {shareUrl && (
        <ShareDialog url={shareUrl} onClose={() => projectStore.setState({ shareUrl: null })} />
      )}
    </>
  )
}
