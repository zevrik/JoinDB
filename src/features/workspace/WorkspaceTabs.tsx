import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { shortcutLabel } from '../../lib/shortcuts'
import styles from './WorkspaceTabs.module.css'
import { TABS, type TabId } from './tabs'
import { useAltKeyTips } from './useAltKeyTips'

type WorkspaceTabsProps = {
  active: TabId
  onChange: (tab: TabId) => void
  /** The id of the panel the tabs control. */
  panelId: string
}

const ICON_PATHS: Record<TabId, ReactNode> = {
  schema: <path d="M2.5 3.5h11v9h-11zM2.5 6.5h11M6.5 6.5v6" />,
  data: (
    <>
      <ellipse cx="8" cy="4" rx="5" ry="1.75" />
      <path d="M3 4v8c0 1 2.2 1.75 5 1.75s5-.75 5-1.75V4M3 8c0 1 2.2 1.75 5 1.75S13 9 13 8" />
    </>
  ),
  queries: <path d="M3 4.5l3.5 3.5L3 11.5M8.5 11.5h4.5" />,
  compare: <path d="M3.5 13V8.5M8 13V3.5M12.5 13V6.5" />,
  optimize: <path d="M9 2L4 9h3.5L7 14l5-7H8.5z" />,
  transactions: (
    <>
      <rect x="3.5" y="7.5" width="9" height="6" rx="1.5" />
      <path d="M5.5 7.5V5.5a2.5 2.5 0 0 1 5 0v2" />
    </>
  ),
  normalize: <path d="M2.5 3.5h5v9h-5zM10 3.5h3.5v4H10zM10 9.5h3.5v3H10M7.5 6h2.5M7.5 11h2.5" />,
}

/**
 * The workspace's sections as tabs (the ARIA tabs pattern): arrow keys move between them,
 * Alt + 1 to 7 jumps from anywhere, and a tap on Alt shows each tab's number to press.
 */
export function WorkspaceTabs({ active, onChange, panelId }: WorkspaceTabsProps) {
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({})
  const keyTips = useAltKeyTips(TABS.length, (index) => {
    const tab = TABS[index]
    if (tab) onChange(tab.id)
  })

  // On a phone the tab row scrolls sideways: keep the open tab in view, even after Alt + 7.
  useEffect(() => {
    refs.current[active]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [active])

  const move = (step: number | 'first' | 'last') => {
    const index = TABS.findIndex((tab) => tab.id === active)
    const next =
      step === 'first'
        ? 0
        : step === 'last'
          ? TABS.length - 1
          : (index + step + TABS.length) % TABS.length
    const tab = TABS[next]
    if (!tab) return
    onChange(tab.id)
    refs.current[tab.id]?.focus()
  }

  return (
    <nav className={styles.nav} aria-label="Workspace">
      <div
        className={styles.tabs}
        role="tablist"
        aria-label="Workspace sections"
        onKeyDown={(event) => {
          const steps: Record<string, number | 'first' | 'last'> = {
            ArrowRight: 1,
            ArrowLeft: -1,
            Home: 'first',
            End: 'last',
          }
          const step = steps[event.key]
          if (step === undefined) return
          event.preventDefault()
          move(step)
        }}
      >
        {TABS.map((tab, index) => {
          const selected = tab.id === active
          return (
            <button
              key={tab.id}
              ref={(element) => {
                refs.current[tab.id] = element
              }}
              type="button"
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              title={`${tab.label} (${shortcutLabel('alt', String(index + 1))})`}
              aria-keyshortcuts={`Alt+${index + 1}`}
              className={styles.tab}
              onClick={() => onChange(tab.id)}
            >
              {selected && (
                <motion.span
                  layoutId="workspace-tab"
                  className={styles.indicator}
                  transition={{ type: 'spring', duration: 0.3, bounce: 0.15 }}
                />
              )}
              {/* The number takes the icon's place, so the row does not shift. */}
              <AnimatePresence initial={false} mode="popLayout">
                {keyTips ? (
                  <motion.kbd
                    key="tip"
                    className={styles.keyTip}
                    aria-hidden="true"
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.6 }}
                    transition={{ duration: 0.12 }}
                  >
                    {index + 1}
                  </motion.kbd>
                ) : (
                  <motion.svg
                    key="icon"
                    className={styles.icon}
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.12 }}
                  >
                    {ICON_PATHS[tab.id]}
                  </motion.svg>
                )}
              </AnimatePresence>
              <span className={styles.label}>{tab.label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
