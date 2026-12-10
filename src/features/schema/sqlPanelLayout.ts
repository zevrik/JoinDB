/** Narrowest the SQL panel may get, in CSS pixels: wide enough for its header's title and buttons. */
export const MIN_PANEL_WIDTH = 380
/** The canvas always keeps at least this much room beside the panel. */
export const MIN_CANVAS_WIDTH = 320
/** Arrow keys move the divider by this many pixels. */
export const RESIZE_STEP = 24
/** With no saved width, the panel takes this share of the studio. */
const DEFAULT_SHARE = 0.38

export const PANEL_LAYOUT_STORAGE_KEY = 'joindb:sql-panel'

export type PanelLayout = {
  open: boolean
  /** null means "use the default share of the studio". */
  width: number | null
}

export const DEFAULT_PANEL_LAYOUT: PanelLayout = { open: true, width: null }

/** The widest the panel can be in a studio of this width. */
export function maxPanelWidth(studioWidth: number): number {
  return Math.max(MIN_PANEL_WIDTH, studioWidth - MIN_CANVAS_WIDTH)
}

/** The width to draw: the saved or default width, kept inside the limits for this studio. */
export function resolvePanelWidth(width: number | null, studioWidth: number): number {
  const wanted = width ?? studioWidth * DEFAULT_SHARE
  return Math.round(Math.min(Math.max(wanted, MIN_PANEL_WIDTH), maxPanelWidth(studioWidth)))
}

/** Reads a saved layout. Storage is user-editable, so anything unexpected falls back to the default. */
export function parsePanelLayout(raw: string | null): PanelLayout {
  if (!raw) return DEFAULT_PANEL_LAYOUT
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return DEFAULT_PANEL_LAYOUT
  }
  if (typeof value !== 'object' || value === null) return DEFAULT_PANEL_LAYOUT
  const open = 'open' in value && typeof value.open === 'boolean' ? value.open : true
  const width =
    'width' in value &&
    typeof value.width === 'number' &&
    Number.isFinite(value.width) &&
    value.width > 0
      ? value.width
      : null
  return { open, width }
}
