// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DistributionChart } from './DistributionChart'

describe('DistributionChart', () => {
  it('lists every bar in a table for screen readers, with "Other values" last', () => {
    render(
      <DistributionChart
        columnName="status"
        distribution={{
          kind: 'top',
          bars: [
            { label: 'paid', count: 60 },
            { label: 'pending', count: 30 },
          ],
          other: 10,
        }}
        total={100}
        version={1}
      />,
    )
    const table = screen.getByRole('table', { name: 'Distribution of status' })
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)
    expect(rows).toEqual(['paid60', 'pending30', 'Other values10'])
    expect(screen.getByText('Top: paid')).toBeTruthy()
    expect(screen.getByText('60%')).toBeTruthy()
  })

  it('labels the ends of a histogram with its range', () => {
    render(
      <DistributionChart
        columnName="price"
        distribution={{
          kind: 'histogram',
          bars: [
            { label: '1', count: 2 },
            { label: '5', count: 1 },
          ],
          min: '1',
          max: '5',
        }}
        total={3}
        version={1}
      />,
    )
    expect(screen.getByRole('figure', { name: 'Distribution of price' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Range' })).toBeTruthy()
  })

  it('says so when every value is different', () => {
    render(
      <DistributionChart columnName="id" distribution={{ kind: 'unique' }} total={5} version={1} />,
    )
    expect(screen.getByText('Every value is different')).toBeTruthy()
  })
})
