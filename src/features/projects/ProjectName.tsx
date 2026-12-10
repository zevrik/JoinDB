import { useEffect, useRef, useState } from 'react'
import { readName, SNAPSHOT_LIMITS } from '../../lib/projectSnapshot'
import styles from './ProjectMenu.module.css'

type ProjectNameProps = {
  name: string
  editing: boolean
  onEditingChange: (editing: boolean) => void
  onRename: (name: string) => void
}

/**
 * The project's name, renamed in place: a click turns it into a field, Enter or clicking away
 * keeps the new name, and Escape puts the old one back.
 */
export function ProjectName({ name, editing, onEditingChange, onRename }: ProjectNameProps) {
  const button = useRef<HTMLButtonElement>(null)
  // Enter and Escape give focus back to the name; a click elsewhere leaves it where it went.
  const refocus = useRef(false)

  useEffect(() => {
    if (editing || !refocus.current) return
    refocus.current = false
    button.current?.focus()
  }, [editing])

  if (editing) {
    return (
      <NameField
        name={name}
        onDone={(next, fromKey) => {
          refocus.current = fromKey
          if (next !== null && next !== name) onRename(next)
          onEditingChange(false)
        }}
      />
    )
  }

  return (
    <button
      ref={button}
      type="button"
      className={styles.nameButton}
      title="Click to rename"
      aria-label={`Rename project: ${name}`}
      onClick={() => onEditingChange(true)}
    >
      <span className={styles.name}>{name}</span>
    </button>
  )
}

type NameFieldProps = {
  name: string
  /** The new name, or null to keep the old one; fromKey when Enter or Escape ended it. */
  onDone: (name: string | null, fromKey: boolean) => void
}

/** Mounted for each edit, so it always starts from the current name, selected. */
function NameField({ name, onDone }: NameFieldProps) {
  const [value, setValue] = useState(name)
  const input = useRef<HTMLInputElement>(null)
  // Removing the field can fire a blur after Enter or Escape: only the first ending counts.
  const done = useRef(false)

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  const finish = (next: string | null, fromKey: boolean) => {
    if (done.current) return
    done.current = true
    onDone(next, fromKey)
  }

  return (
    <input
      ref={input}
      className={styles.nameInput}
      aria-label="Project name"
      value={value}
      maxLength={SNAPSHOT_LIMITS.name}
      // Grows with the name where field-sizing is not supported.
      size={Math.max(value.length, 8)}
      spellCheck={false}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => finish(readName(value), false)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(readName(value), true)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          // This Escape only cancels the rename; it must not also close a dialog behind.
          event.stopPropagation()
          finish(null, true)
        }
      }}
    />
  )
}
