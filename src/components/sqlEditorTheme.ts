import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

/** Editor chrome in the brand theme. Every colour is a design token from index.css. */
const chrome = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'var(--color-editor-bg)',
      color: 'var(--color-text)',
      fontSize: 'var(--font-size-sm)',
    },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
    '.cm-content': { caretColor: 'var(--color-brand-cyan)' },
    '.cm-cursor, .cm-dropCursor': {
      borderLeft: '2px solid var(--color-brand-cyan)',
    },

    '.cm-gutters': {
      backgroundColor: 'var(--color-editor-bg)',
      color: 'var(--color-editor-gutter)',
      border: 'none',
      borderRight: '1px solid var(--color-border)',
    },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 var(--space-2) 0 var(--space-3)' },
    '.cm-foldGutter .cm-gutterElement': { color: 'var(--color-editor-gutter)' },
    '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--color-brand-violet)' },

    '.cm-activeLine': { backgroundColor: 'var(--color-editor-active-line)' },
    '.cm-activeLineGutter': {
      backgroundColor: 'var(--color-editor-active-line)',
      color: 'var(--color-text)',
    },

    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      { backgroundColor: 'var(--color-editor-selection)' },
    '.cm-selectionMatch': { backgroundColor: 'var(--color-editor-match)' },
    '&.cm-focused .cm-matchingBracket': {
      backgroundColor: 'transparent',
      outline: '1px solid var(--color-brand-violet)',
      borderRadius: '2px',
    },
    '&.cm-focused .cm-nonmatchingBracket': { outline: '1px solid var(--color-danger)' },

    '.cm-foldPlaceholder': {
      backgroundColor: 'var(--color-surface-raised)',
      border: '1px solid var(--color-border)',
      color: 'var(--color-text-muted)',
    },

    // Autocomplete and other popups.
    '.cm-tooltip': {
      backgroundColor: 'var(--color-surface-raised)',
      border: '1px solid var(--color-border)',
      borderRadius: 'var(--radius)',
      boxShadow: 'var(--shadow-raised)',
      overflow: 'hidden',
    },
    '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)' },
    '.cm-tooltip-autocomplete > ul > li': { padding: '2px var(--space-2)' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'var(--color-accent)',
      color: 'var(--color-on-accent)',
    },
    '.cm-completionMatchedText': { textDecoration: 'none', fontWeight: '700' },

    // Search and replace panel.
    '.cm-panels': {
      backgroundColor: 'var(--color-surface-raised)',
      color: 'var(--color-text)',
    },
    '.cm-panels.cm-panels-bottom': { borderTop: '1px solid var(--color-border)' },
    '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--color-border)' },
    '.cm-textfield': {
      backgroundColor: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      borderRadius: 'var(--radius)',
      color: 'var(--color-text)',
    },
    '.cm-button': {
      backgroundImage: 'none',
      backgroundColor: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      borderRadius: 'var(--radius)',
      color: 'var(--color-text)',
    },
    '.cm-searchMatch': {
      backgroundColor: 'var(--color-editor-match)',
      outline: '1px solid var(--color-brand-cyan)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'var(--color-editor-selection)',
    },
  },
  { dark: true },
)

/** SQL syntax colours, from the brand palette: violet keywords, cyan types, blue built-ins. */
const highlight = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--color-syntax-keyword)', fontWeight: '600' },
  { tag: t.typeName, color: 'var(--color-syntax-type)' },
  { tag: [t.standard(t.name), t.function(t.variableName)], color: 'var(--color-syntax-builtin)' },
  { tag: [t.special(t.name), t.special(t.string)], color: 'var(--color-syntax-builtin)' },
  { tag: t.string, color: 'var(--color-syntax-string)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--color-syntax-number)' },
  {
    tag: [t.lineComment, t.blockComment, t.comment],
    color: 'var(--color-syntax-comment)',
    fontStyle: 'italic',
  },
  { tag: t.operator, color: 'var(--color-syntax-operator)' },
  {
    tag: [t.punctuation, t.paren, t.brace, t.squareBracket],
    color: 'var(--color-syntax-punctuation)',
  },
  { tag: t.name, color: 'var(--color-text)' },
  { tag: t.invalid, color: 'var(--color-danger)' },
])

export const sqlEditorTheme = [chrome, syntaxHighlighting(highlight)]
