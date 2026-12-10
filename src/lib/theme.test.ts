// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { currentTheme, setTheme, THEME_STORAGE_KEY, toggleTheme } from './theme'

afterEach(() => {
  delete document.documentElement.dataset.theme
  localStorage.clear()
  document.head.innerHTML = ''
})

describe('theme', () => {
  it('is dark until light is chosen', () => {
    expect(currentTheme()).toBe('dark')
  })

  it('switches the page, remembers the choice and recolours the browser chrome', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#0b0d16" />'
    setTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#f4f5fb',
    )
    toggleTheme()
    expect(currentTheme()).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
  })
})
