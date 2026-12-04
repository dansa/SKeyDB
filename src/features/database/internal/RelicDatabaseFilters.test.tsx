import {fireEvent, render, screen, within} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import {RelicDatabaseFilters} from './RelicDatabaseFilters'

describe('RelicDatabaseFilters', () => {
  it('renders a single-select tier row and persistent multi-select display scopes', () => {
    const onTierFilterChange = vi.fn()
    const onDisplayScopeToggle = vi.fn()
    const onSetFilterChange = vi.fn()

    render(
      <RelicDatabaseFilters
        categoryFilter='ALL'
        displayScopes={['STANDARD', 'DIMENSIONAL_IMAGE', 'OTHER']}
        onCategoryFilterChange={vi.fn()}
        onDisplayScopeToggle={onDisplayScopeToggle}
        onQueryChange={vi.fn()}
        onSetFilterChange={onSetFilterChange}
        onTierFilterChange={onTierFilterChange}
        query=''
        searchInputRef={{current: null}}
        setFilter={null}
        tierFilter='SILVER'
      />,
    )

    expect(screen.getByRole('button', {name: 'Silver'})).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', {name: 'Display Standard'})).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', {name: 'Display Events'})).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('searchbox', {name: 'Search relics'})).toHaveAttribute(
      'placeholder',
      'Name, set, category, or Awakener',
    )
    expect(screen.queryByText('Saved for future visits')).not.toBeInTheDocument()
    const displayGroup = screen.getByRole('group', {name: 'Display'})
    expect(within(displayGroup).getByText('Display').parentElement).toHaveClass('sr-only')

    fireEvent.click(screen.getByRole('button', {name: 'Gold'}))
    fireEvent.click(screen.getByRole('button', {name: 'Display Events'}))
    const advanced = screen.getByRole('button', {name: 'Advanced filters'})
    expect(advanced).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(advanced)
    expect(screen.getByRole('button', {name: 'Supremacy'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'Discernment'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: 'Dominion', exact: true}))

    expect(onTierFilterChange).toHaveBeenCalledWith('GOLD')
    expect(onDisplayScopeToggle).toHaveBeenCalledWith('EVENT')
    expect(onSetFilterChange).toHaveBeenCalledWith('relic-set-dominion-rouse')
    expect(
      within(screen.getByRole('group', {name: 'Realm'}))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Ultra', 'Caro', 'Aequor'])
  })
})
