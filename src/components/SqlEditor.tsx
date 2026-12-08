import { PostgreSQL, sql } from '@codemirror/lang-sql'
import { Annotation, EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'
import { minimalChange } from '../lib/minimalChange'
import styles from './SqlEditor.module.css'

export type LineFlash = { lines: readonly number[]; key: number }

type SqlEditorProps = {
  value: string
  onChange: (value: string) => void
  /** Lines (1-based) to flash briefly. Pass a new `key` to flash again. */
  flash?: LineFlash | null
  label: string
}

const FLASH_MS = 1200

/** Marks changes that came from the `value` prop, so they are not echoed back through onChange. */
const fromProps = Annotation.define<boolean>()
const setFlash = StateEffect.define<readonly number[]>()
const clearFlash = StateEffect.define<null>()
const flashLine = Decoration.line({ class: 'cm-flash-line' })

const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let next = decorations.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (effect.is(clearFlash)) next = Decoration.none
      if (effect.is(setFlash)) {
        const { doc } = transaction.state
        const ranges = effect.value
          .filter((line) => line >= 1 && line <= doc.lines)
          .map((line) => flashLine.range(doc.line(line).from))
        next = Decoration.set(ranges, true)
      }
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

const theme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'var(--color-surface)',
      color: 'var(--color-text)',
      fontSize: 'var(--font-size-sm)',
    },
    '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
    '.cm-gutters': {
      backgroundColor: 'var(--color-surface)',
      color: 'var(--color-text-muted)',
      borderRight: '1px solid var(--color-border)',
    },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--color-surface-raised)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-cursor': { borderLeftColor: 'var(--color-text)' },
  },
  { dark: true },
)

/** A CodeMirror 6 SQL editor that stays in sync with `value` without fighting the user's typing. */
export function SqlEditor({ value, onChange, flash, label }: SqlEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  const initialRef = useRef({ value, label })

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: initialRef.current.value,
        extensions: [
          basicSetup,
          sql({ dialect: PostgreSQL }),
          theme,
          flashField,
          EditorView.contentAttributes.of({ 'aria-label': initialRef.current.label }),
          EditorView.updateListener.of((update) => {
            const external = update.transactions.some((tr) => tr.annotation(fromProps))
            if (update.docChanged && !external) onChangeRef.current(update.state.doc.toString())
          }),
        ],
      }),
    })
    viewRef.current = view
    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current === value) return
    view.dispatch({ changes: minimalChange(current, value), annotations: fromProps.of(true) })
  }, [value])

  useEffect(() => {
    const view = viewRef.current
    if (!view || !flash || flash.lines.length === 0) return
    view.dispatch({ effects: setFlash.of(flash.lines) })
    const timer = window.setTimeout(() => view.dispatch({ effects: clearFlash.of(null) }), FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [flash])

  return <div ref={hostRef} className={styles.editor} />
}
