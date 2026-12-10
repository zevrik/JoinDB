import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import styles from './Menu.module.css'

export type MenuItem =
  | {
      id: string
      label: string
      onSelect: () => void
      /** Shown on the right, e.g. "Ctrl S". */
      shortcut?: string
      disabled?: boolean
      tone?: 'danger'
    }
  | { id: string; separator: true }

type MenuProps = {
  /** What the trigger button shows. */
  trigger: ReactNode
  /** The trigger's accessible name, when its content is not plain text. */
  label?: string
  triggerClassName?: string
  items: readonly MenuItem[]
  /** Shown at the top of the menu, above the items, e.g. the signed-in account. */
  header?: ReactNode
  align?: 'start' | 'end'
}

const isAction = (item: MenuItem) => !('separator' in item) && !item.disabled

/**
 * A button that opens a list of actions (the ARIA menu button pattern): arrow keys move between
 * items, Enter picks one, Escape or a click outside closes it and focus goes back to the button.
 */
export function Menu({
  trigger,
  label,
  triggerClassName,
  items,
  header,
  align = 'start',
}: MenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  const focusItem = (from: number, step: 1 | -1) => {
    const count = items.length
    for (let offset = 1; offset <= count; offset += 1) {
      const index = (from + step * offset + count * 2) % count
      const item = items[index]
      if (item && isAction(item)) {
        itemRefs.current[index]?.focus()
        return
      }
    }
  }

  const close = (restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) button.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus()
    const onPointerDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    const current = itemRefs.current.findIndex((element) => element === document.activeElement)
    if (event.key === 'ArrowDown') focusItem(current, 1)
    else if (event.key === 'ArrowUp') focusItem(current === -1 ? 0 : current, -1)
    else if (event.key === 'Home') focusItem(-1, 1)
    else if (event.key === 'End') focusItem(items.length, -1)
    else if (event.key === 'Escape') close(true)
    else if (event.key === 'Tab') close(false)
    else return
    if (event.key !== 'Tab') event.preventDefault()
  }

  return (
    <div className={styles.root} ref={root}>
      <button
        ref={button}
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        {trigger}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            className={styles.menu}
            data-align={align}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
          >
            {header && <div className={styles.header}>{header}</div>}
            {items.map((item, index) =>
              'separator' in item ? (
                <div key={item.id} className={styles.separator} role="separator" />
              ) : (
                <button
                  key={item.id}
                  ref={(element) => {
                    itemRefs.current[index] = element
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={styles.item}
                  data-tone={item.tone}
                  disabled={item.disabled}
                  onClick={() => {
                    close(true)
                    item.onSelect()
                  }}
                >
                  <span>{item.label}</span>
                  {item.shortcut && <kbd className={styles.shortcut}>{item.shortcut}</kbd>}
                </button>
              ),
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
