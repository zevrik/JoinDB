// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BeforeAfter } from './BeforeAfter'

const before = {
  ok: true as const,
  cost: { rowsExamined: 9060, comparisons: 9150, rowsEmitted: 150 },
  totalSteps: 18000,
  plan: [],
}

describe('BeforeAfter', () => {
  it('shows both runs side by side with the change', () => {
    render(
      <BeforeAfter
        before={before}
        after={{ rowsExamined: 210, comparisons: 9150, rowsEmitted: 150 }}
      />,
    )
    const rows = screen.getByText('Rows examined').closest('div')?.parentElement
    if (!rows) throw new Error('no metric')
    expect(within(rows).getByText('▼ 98% less')).toBeTruthy()
    expect(within(rows).getByText('9,060')).toBeTruthy()
    expect(within(rows).getByText('210')).toBeTruthy()
    expect(screen.getByText('no change')).toBeTruthy()
  })

  it('explains when the query was too big to run without indexes', () => {
    render(
      <BeforeAfter
        before={{ ok: false, message: 'This query needs more than 20,000,000 steps.' }}
        after={{ rowsExamined: 1, comparisons: 1, rowsEmitted: 1 }}
      />,
    )
    expect(screen.getByText('This query needs more than 20,000,000 steps.')).toBeTruthy()
  })
})
