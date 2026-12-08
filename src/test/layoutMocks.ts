/**
 * jsdom has no layout engine. React Flow and CodeMirror call a few layout APIs on mount; these
 * stand-ins let them render in tests. Nothing here is used in the real app.
 */
export function installLayoutMocks(): void {
  // React Flow hides a node until a ResizeObserver reports its size, so report every observed
  // element straight away; otherwise nodes stay visibility:hidden and have no accessible name.
  class ResizeObserverMock {
    private readonly callback: ResizeObserverCallback
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback
    }
    observe(target: Element): void {
      this.callback([{ target } as ResizeObserverEntry], this)
    }
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver ??= ResizeObserverMock

  // A non-zero size counts as "measured" for React Flow.
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: {
      configurable: true,
      get(this: HTMLElement) {
        return Number.parseFloat(this.style.width) || 1
      },
    },
    offsetHeight: {
      configurable: true,
      get(this: HTMLElement) {
        return Number.parseFloat(this.style.height) || 1
      },
    },
  })

  class DOMMatrixReadOnlyMock {
    m22: number
    constructor(transform?: string) {
      const scale = /scale\(([\d.]+)\)/.exec(transform ?? '')?.[1]
      this.m22 = scale ? Number(scale) : 1
    }
  }
  if (!('DOMMatrixReadOnly' in globalThis)) {
    Object.defineProperty(globalThis, 'DOMMatrixReadOnly', { value: DOMMatrixReadOnlyMock })
  }

  const emptyRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] })
  const zeroRect = () => new DOMRect(0, 0, 0, 0)
  Range.prototype.getClientRects ??= emptyRects as unknown as () => DOMRectList
  Range.prototype.getBoundingClientRect ??= zeroRect

  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}
