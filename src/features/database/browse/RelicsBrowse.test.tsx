import '@testing-library/jest-dom/vitest'
import {render, screen, fireEvent, waitFor} from '@testing-library/react'
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router'
import {afterEach, describe, expect, it} from 'vitest'

import {RELIC_DATABASE_BROWSE_DEFAULTS} from '@/domain/relic-database-browse-state'
import {buildRelicDatabaseViewResult} from '@/domain/relic-database-view'

import {databaseRelics} from '../data'
import {RelicsBrowse} from './RelicsBrowse'
import {useEntityBrowseController} from './useEntityBrowseController'

function RelicsBrowseHarness() {
  const location = useLocation()
  const navigate = useNavigate()
  const locationNavigationType = useNavigationType()
  const controller = useEntityBrowseController({
    activeEntity: 'relics',
    browseOrigin: null,
    isDetailOpen: false,
    locationKey: location.key,
    locationNavigationType,
    locationPathname: location.pathname,
    locationSearch: location.search,
    locationState: location.state,
    navigate,
    routeEntity: 'relics',
  })

  return <RelicsBrowse controller={controller} />
}

function renderRelicsBrowse(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route element={<RelicsBrowseHarness />} path='/database/relics' />
      </Routes>
    </MemoryRouter>,
  )
}

function getResultsSummary(expectedText: string) {
  return screen.getByText((_, element) => element?.textContent === expectedText)
}

function getHiddenMatchesPanel() {
  return screen.getByRole('button', {name: 'Show hidden matches'}).parentElement
}

afterEach(() => {
  window.localStorage.clear()
})

describe('RelicsBrowse display-scope recovery', () => {
  it('reports every Pendulum family hidden by the default Display scopes and makes them reachable', async () => {
    renderRelicsBrowse('/database/relics?category=PENDULUM')

    expect(getHiddenMatchesPanel()).toHaveTextContent('50 matching relics are hidden by Display.')
    expect(screen.getByText('No relics match the current filters.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', {name: 'Show hidden matches'}))

    await waitFor(() => {
      expect(getResultsSummary(`50 of ${String(databaseRelics.length)}`)).toBeInTheDocument()
    })
    expect(screen.queryByText(/hidden by Display/)).not.toBeInTheDocument()
  })

  it('reports hidden Event matches while preserving already visible cross-category families', () => {
    renderRelicsBrowse('/database/relics?category=EVENT')

    const allEventMatches = buildRelicDatabaseViewResult(databaseRelics, {
      ...RELIC_DATABASE_BROWSE_DEFAULTS,
      categoryFilter: 'EVENT',
    })
    const defaultEventMatches = buildRelicDatabaseViewResult(
      databaseRelics,
      {...RELIC_DATABASE_BROWSE_DEFAULTS, categoryFilter: 'EVENT'},
      {displayScopes: ['STANDARD', 'DIMENSIONAL_IMAGE', 'OTHER']},
    )

    expect(defaultEventMatches.relics.length).toBeGreaterThan(0)
    expect(defaultEventMatches.hiddenByDisplayCount).toBeGreaterThan(0)
    expect(getHiddenMatchesPanel()).toHaveTextContent(
      `${String(defaultEventMatches.hiddenByDisplayCount)} matching relics are hidden by Display.`,
    )
    expect(
      getResultsSummary(
        `${String(defaultEventMatches.relics.length)} of ${String(databaseRelics.length)}`,
      ),
    ).toBeInTheDocument()
    expect(allEventMatches.relics.map((relic) => relic.id).sort()).toEqual(
      databaseRelics
        .filter((relic) => relic.categories.includes('EVENT'))
        .map((relic) => relic.id)
        .sort(),
    )
  })

  it('recovers category and tier intersection matches without changing URL filters', async () => {
    renderRelicsBrowse('/database/relics?category=EVENT&tier=SILVER')

    const filters = {
      ...RELIC_DATABASE_BROWSE_DEFAULTS,
      categoryFilter: 'EVENT',
      tierFilter: 'SILVER',
    } as const
    const allMatches = buildRelicDatabaseViewResult(databaseRelics, filters)
    const defaultMatches = buildRelicDatabaseViewResult(databaseRelics, filters, {
      displayScopes: ['STANDARD', 'DIMENSIONAL_IMAGE', 'OTHER'],
    })
    expect(allMatches.relics.map((relic) => relic.id)).toContain('relic-0357')
    expect(allMatches.relics.map((relic) => relic.id)).not.toContain('relic-0200')
    expect(defaultMatches.hiddenByDisplayCount).toBeGreaterThan(0)
    expect(getHiddenMatchesPanel()).toHaveTextContent(
      defaultMatches.hiddenByDisplayCount === 1
        ? '1 matching relic is hidden by Display.'
        : `${String(defaultMatches.hiddenByDisplayCount)} matching relics are hidden by Display.`,
    )

    fireEvent.click(screen.getByRole('button', {name: 'Show hidden matches'}))

    await waitFor(() => {
      expect(
        getResultsSummary(
          `${String(allMatches.relics.length)} of ${String(databaseRelics.length)}`,
        ),
      ).toBeInTheDocument()
    })
    expect(screen.getByRole('button', {name: /^Events$/})).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', {name: 'Silver'})).toHaveAttribute('aria-pressed', 'true')
    expect(JSON.parse(window.localStorage.getItem('database-browse-preferences') ?? '{}')).toEqual(
      expect.objectContaining({
        relics: {
          displayScopes: ['STANDARD', 'DIMENSIONAL_IMAGE', 'OTHER', 'EVENT'],
        },
      }),
    )
  })
})
