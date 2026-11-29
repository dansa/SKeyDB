import {useState} from 'react'

import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react'
import {MemoryRouter, useNavigate, useSearchParams} from 'react-router'
import {afterEach, vi} from 'vitest'

import App from './App'
import {createTestMediaQueryList} from './test/domLayoutMocks'

const appShellTestState = vi.hoisted(() => ({builderError: null as Error | null}))

vi.mock('./features/builder/BuilderPage', () => ({
  BuilderPage: () => {
    if (appShellTestState.builderError) throw appShellTestState.builderError
    return <h2>Builder page</h2>
  },
}))

vi.mock('./features/builder-v2/BuilderV2Page', () => ({
  BuilderV2Page: () => <h2>Builder V2 page</h2>,
}))

vi.mock('./features/collection/CollectionPage', () => ({
  CollectionPage: () => <h2>Collection page</h2>,
}))

vi.mock('./pages/DZonePage', () => ({
  DZonePage: () => (
    <>
      <h1>D-Effect Zone</h1>
      <p>Current Season: 60 · May 11, 2026 - May 25, 2026</p>
    </>
  ),
}))

vi.mock('./pages/DZoneHistoryPage', () => ({
  DZoneHistoryPage: () => <h1>D-Zone Archive</h1>,
}))

vi.mock('./pages/TimelinePage', () => ({
  TimelinePage: () => {
    const [searchParams, setSearchParams] = useSearchParams()
    const [priceMode, setPriceMode] = useState('silver-prime')
    return (
      <>
        <h2>Events page</h2>
        <span data-testid='timeline-price-mode'>{priceMode}</span>
        <button
          onClick={() => {
            setPriceMode('usd-estimate')
          }}
          type='button'
        >
          Set USD price mode
        </button>
        <button
          onClick={() => {
            const nextParams = new URLSearchParams(searchParams)
            nextParams.set('view', 'banners')
            setSearchParams(nextParams, {replace: true})
          }}
          type='button'
        >
          Change timeline view
        </button>
      </>
    )
  },
}))

interface MatchMediaEntry {
  dispatchChange: (matches: boolean) => void
  mediaQueryList: MediaQueryList
}

const originalMatchMedia = window.matchMedia
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

afterEach(() => {
  appShellTestState.builderError = null
  window.localStorage.clear()
  window.matchMedia = originalMatchMedia
  if (originalClipboard) {
    Object.defineProperty(navigator, 'clipboard', originalClipboard)
  } else {
    Reflect.deleteProperty(navigator, 'clipboard')
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function mockMatchMedia(initialMatches: Record<string, boolean> = {}) {
  const entries = new Map<string, MatchMediaEntry>()

  window.matchMedia = vi.fn((query: string): MediaQueryList => {
    const existingEntry = entries.get(query)
    if (existingEntry) return existingEntry.mediaQueryList

    let matches = initialMatches[query] ?? false
    const mediaQueryList = createTestMediaQueryList({
      getMatches: () => matches,
      media: query,
    })

    entries.set(query, {
      dispatchChange: (nextMatches: boolean) => {
        matches = nextMatches
        mediaQueryList.dispatchEvent(new Event('change'))
      },
      mediaQueryList,
    })

    return mediaQueryList
  })

  return {
    setMatches: (query: string, matches: boolean) => {
      entries.get(query)?.dispatchChange(matches)
    },
  }
}

describe('App shell', () => {
  it('shows one copyable incident when a failed preload also reaches the route boundary', async () => {
    const error = new TypeError(
      `Failed to fetch dynamically imported module: ${window.location.origin}/assets/BuilderPage.js?migration=secret-value`,
    )
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 Chrome/109.0.0.0 Mobile Safari/537.36',
    )
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {writeText},
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : input.toString()
        if (url.includes('version.json')) {
          return new Response(JSON.stringify({buildId: 'dev'}), {
            headers: {'content-type': 'application/json'},
            status: 200,
          })
        }
        return new Response('<!doctype html>', {
          headers: {'content-type': 'text/html; charset=utf-8'},
          status: 200,
        })
      }),
    )

    const {rerender} = render(
      <MemoryRouter initialEntries={['/builder']}>
        <App />
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', {name: /builder page/i})).toBeInTheDocument()

    const preloadError = new Event('vite:preloadError', {cancelable: true})
    Object.defineProperty(preloadError, 'payload', {value: error})
    act(() => {
      window.dispatchEvent(preloadError)
    })

    appShellTestState.builderError = error
    rerender(
      <MemoryRouter initialEntries={['/builder']}>
        <App />
      </MemoryRouter>,
    )

    const incident = await screen.findByRole('region', {name: 'SKeyDB loading incident'})
    expect(incident).toHaveTextContent(/required page file could not be loaded/i)
    expect(incident).toHaveTextContent(/Reference: MODULE-/i)
    expect(incident).toHaveTextContent(/below.*supported chrome 110/i)
    expect(await within(incident).findByText(/returned HTML instead of JavaScript/i)).toBeVisible()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByText(/unexpected loading problem/i)).not.toBeInTheDocument()

    fireEvent.click(within(incident).getByRole('button', {name: /copy diagnostics/i}))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1)
    })
    expect(writeText.mock.calls[0]?.[0]).toContain('Category: asset-load')
    expect(writeText.mock.calls[0]?.[0]).toContain('Asset: /assets/BuilderPage.js')
    expect(writeText.mock.calls[0]?.[0]).toContain('Asset probe: 200 text/html (HTML response)')
    expect(writeText.mock.calls[0]?.[0]).not.toContain('secret-value')
  })

  it('renders app navigation and title', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', {name: 'SKeyDB home'})).toHaveAttribute('href', '/')
    const primaryHeading = screen.getByRole('heading', {
      level: 1,
      name: 'Morimens database and team builder',
    })
    expect(screen.getAllByRole('heading', {level: 1})).toEqual([primaryHeading])
    const desktopNav = screen.getByRole('navigation', {name: /primary navigation desktop/i})
    expect(within(desktopNav).getByRole('link', {name: /database/i})).toBeInTheDocument()
    expect(within(desktopNav).getByRole('link', {name: /d-zone/i})).toBeInTheDocument()
    expect(within(desktopNav).getByRole('link', {name: /^builder$/i})).toBeInTheDocument()
    expect(within(desktopNav).getByRole('link', {name: /collection/i})).toBeInTheDocument()
  })

  it('preserves timeline state when only the search parameters change', async () => {
    render(
      <MemoryRouter initialEntries={['/timeline']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', {name: /events page/i})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /set usd price mode/i}))
    expect(screen.getByTestId('timeline-price-mode')).toHaveTextContent('usd-estimate')

    fireEvent.click(screen.getByRole('button', {name: /change timeline view/i}))

    await waitFor(() => {
      expect(screen.getByTestId('timeline-price-mode')).toHaveTextContent('usd-estimate')
    })
  })

  it('uses separate desktop and mobile navigation surfaces', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const desktopNav = screen.getByRole('navigation', {name: /primary navigation desktop/i})
    const mobileQuickNav = screen.getByRole('navigation', {
      name: /primary navigation mobile quick links/i,
    })
    const mobileOverflowNav = getMobileOverflowNav()
    const menuButton = screen.getByRole('button', {name: /more/i})

    expect(desktopNav).toHaveClass('site-desktop-nav')
    expect(mobileQuickNav).toHaveClass('site-mobile-quick-nav')
    expect(mobileOverflowNav).toHaveClass('mobile-site-nav')
    expect(menuButton).toHaveClass('site-mobile-menu-button')
    expect(menuButton).toHaveAttribute('aria-controls', 'mobile-primary-navigation')
  })

  it('toggles mobile overflow menu disclosure state', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const menuButton = screen.getByRole('button', {name: /more/i})
    const mobileOverflowNav = getMobileOverflowNav()

    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    expect(mobileOverflowNav).toHaveAttribute('aria-hidden', 'true')
    expect(mobileOverflowNav).toHaveAttribute('inert')

    fireEvent.click(menuButton)

    expect(screen.getByRole('button', {name: /close/i})).toHaveAttribute('aria-expanded', 'true')
    expect(mobileOverflowNav).toHaveAttribute('aria-hidden', 'false')
    expect(mobileOverflowNav).not.toHaveAttribute('inert')
  })

  it('closes the mobile overflow menu with Escape', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const menuButton = screen.getByRole('button', {name: /more/i})
    fireEvent.click(menuButton)
    const builderLink = within(getMobileOverflowNav()).getByRole('link', {name: 'Builder'})
    builderLink.focus()
    fireEvent.keyDown(builderLink, {key: 'Escape'})

    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    expect(menuButton).toHaveFocus()
  })

  it('closes the mobile overflow menu after choosing a route link', async () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', {name: /more/i}))
    fireEvent.click(within(getMobileOverflowNav()).getByRole('link', {name: /^builder$/i}))

    await waitFor(() => {
      expect(screen.getByRole('button', {name: /more/i})).toHaveAttribute('aria-expanded', 'false')
    })
  })

  it('closes the mobile overflow menu after a router location change', async () => {
    render(
      <MemoryRouter>
        <App />
        <ProgrammaticRouteButton to='/collection' />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', {name: /more/i}))
    fireEvent.click(screen.getByRole('button', {name: /programmatic route/i}))

    await waitFor(() => {
      expect(screen.getByRole('button', {name: /more/i})).toHaveAttribute('aria-expanded', 'false')
    })
  })

  it('derives mobile quick links and overflow from the same nav order', () => {
    mockMatchMedia({'(min-width: 30rem)': true, '(min-width: 40rem)': false})

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const mobileQuickNav = screen.getByRole('navigation', {
      name: /primary navigation mobile quick links/i,
    })
    expect(
      within(mobileQuickNav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Database', 'Events', 'D-Zone'])

    fireEvent.click(screen.getByRole('button', {name: /more/i}))

    expect(
      within(getMobileOverflowNav())
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Builder', 'Collection', 'About'])
  })

  it('offers one Builder link from the mobile overflow menu', () => {
    mockMatchMedia({'(min-width: 30rem)': true, '(min-width: 40rem)': false})

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const mobileQuickNav = screen.getByRole('navigation', {
      name: /primary navigation mobile quick links/i,
    })
    expect(within(mobileQuickNav).queryByRole('link', {name: 'Builder'})).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', {name: /more/i}))

    const menu = within(getMobileOverflowNav())
    expect(menu.getByRole('link', {name: 'Builder'})).toHaveAttribute('href', '/builder')
    expect(menu.queryByRole('link', {name: 'Builder V2'})).not.toBeInTheDocument()
  })

  it('keeps the overflow menu available until the desktop navigation takes over', () => {
    const matchMedia = mockMatchMedia()

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', {name: /more/i}))
    act(() => {
      matchMedia.setMatches('(min-width: 40rem)', true)
    })
    expect(screen.getByRole('button', {name: /close/i})).toHaveAttribute('aria-expanded', 'true')

    act(() => {
      matchMedia.setMatches('(min-width: 48rem)', true)
    })
    expect(screen.getByRole('button', {name: /more/i})).toHaveAttribute('aria-expanded', 'false')

    act(() => {
      matchMedia.setMatches('(min-width: 48rem)', false)
    })

    expect(screen.getByRole('button', {name: /more/i})).toHaveAttribute('aria-expanded', 'false')
  })

  it('marks the mobile menu button when the active overflow link is hidden', () => {
    mockMatchMedia({'(min-width: 30rem)': false, '(min-width: 40rem)': false})

    render(
      <MemoryRouter initialEntries={['/builder']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('button', {name: /more/i})).toHaveClass(
      'site-mobile-menu-button--active-overflow',
    )
  })

  it('does not mark the mobile menu button once the active route is visible', () => {
    mockMatchMedia({'(min-width: 30rem)': true, '(min-width: 40rem)': false})

    render(
      <MemoryRouter initialEntries={['/d-zone']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('button', {name: /more/i})).not.toHaveClass(
      'site-mobile-menu-button--active-overflow',
    )
  })

  it('opens About from the desktop navigation on another page', async () => {
    render(
      <MemoryRouter initialEntries={['/collection']}>
        <App />
      </MemoryRouter>,
    )

    const desktopNav = screen.getByRole('navigation', {name: /primary navigation desktop/i})
    expect(within(desktopNav).queryByRole('button', {name: 'Feedback'})).not.toBeInTheDocument()
    const aboutLink = within(desktopNav).getByRole('link', {name: 'About'})
    fireEvent.click(aboutLink)
    expect(await screen.findByRole('heading', {level: 1, name: 'About SKeyDB'})).toBeVisible()
    expect(aboutLink).toHaveAttribute('aria-current', 'page')
  })

  it('opens About from More and closes the mobile menu after navigation', async () => {
    mockMatchMedia({'(min-width: 30rem)': true, '(min-width: 40rem)': false})

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const mobileQuickNav = screen.getByRole('navigation', {
      name: /primary navigation mobile quick links/i,
    })
    expect(within(mobileQuickNav).queryByRole('link', {name: 'About'})).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', {name: /more/i}))
    fireEvent.click(within(getMobileOverflowNav()).getByRole('link', {name: 'About'}))
    expect(await screen.findByRole('heading', {level: 1, name: 'About SKeyDB'})).toBeVisible()
    expect(screen.getByRole('button', {name: /more/i})).toHaveAttribute('aria-expanded', 'false')
  })

  it('switches between Builder versions even after the old beta prompt was dismissed', async () => {
    window.localStorage.setItem('skeydb.builderV2Beta.classicDismissedFor.v1', 'dev')
    window.localStorage.setItem('skeydb.builderV2Beta.v2DismissedFor.v1', 'dev')

    render(
      <MemoryRouter initialEntries={['/builder?classic=1']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', {name: /^builder page$/i})).toBeInTheDocument()
    const versionNav = within(screen.getByRole('navigation', {name: 'Builder version'}))
    expect(versionNav.getByText('Classic Builder')).toHaveAttribute('aria-current', 'page')

    fireEvent.click(versionNav.getByRole('link', {name: 'Builder V2'}))
    expect(await screen.findByRole('heading', {name: /builder v2 page/i})).toBeInTheDocument()
    expect(versionNav.getByText('Builder V2')).toHaveAttribute('aria-current', 'page')

    fireEvent.click(versionNav.getByRole('link', {name: 'Classic Builder'}))
    expect(await screen.findByRole('heading', {name: /^builder page$/i})).toBeInTheDocument()
  })

  it('saves the default without leaving the current Builder V2 workspace', async () => {
    render(
      <MemoryRouter initialEntries={['/builder-v2/']}>
        <App />
      </MemoryRouter>,
    )

    const workspace = await screen.findByRole('heading', {name: /builder v2 page/i})
    fireEvent.click(screen.getByRole('button', {name: 'Make V2 default'}))
    expect(window.localStorage.getItem('skeydb.builderV2Beta.default.v1')).toBe('1')
    expect(workspace).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', {name: 'Use classic by default'}))
    expect(window.localStorage.getItem('skeydb.builderV2Beta.default.v1')).toBe('0')
    expect(workspace).toBeInTheDocument()
  })

  it('follows the saved Builder default and keeps the classic link available', async () => {
    window.localStorage.setItem('skeydb.builderV2Beta.default.v1', '1')

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const desktopNav = within(screen.getByRole('navigation', {name: 'Primary navigation desktop'}))
    const headerBuilderLink = desktopNav.getByRole('link', {name: 'Builder'})
    expect(headerBuilderLink).toHaveAttribute('href', '/builder')
    expect(desktopNav.queryByRole('link', {name: /builder v2/i})).not.toBeInTheDocument()

    fireEvent.click(headerBuilderLink)
    expect(await screen.findByRole('heading', {name: /builder v2 page/i})).toBeInTheDocument()
    expect(headerBuilderLink).toHaveAttribute('aria-current', 'page')

    fireEvent.click(screen.getByRole('button', {name: 'More'}))
    const overflow = within(getMobileOverflowNav())
    expect(overflow.getByRole('link', {name: 'Builder'})).toHaveAttribute('aria-current', 'page')

    const versionNav = within(screen.getByRole('navigation', {name: 'Builder version'}))
    const classic = versionNav.getByRole('link', {name: 'Classic Builder'})
    expect(classic).toHaveAttribute('href', '/builder?classic=1')
    fireEvent.click(classic)
    expect(await screen.findByRole('heading', {name: /^builder page$/i})).toBeInTheDocument()
    expect(headerBuilderLink).toHaveAttribute('aria-current', 'page')
    expect(window.localStorage.getItem('skeydb.builderV2Beta.default.v1')).toBe('1')
  })
})

function getMobileOverflowNav(): HTMLElement {
  const mobileOverflowNav = document.getElementById('mobile-primary-navigation')
  if (!mobileOverflowNav) {
    throw new Error('Expected mobile overflow nav to exist')
  }
  return mobileOverflowNav
}

function ProgrammaticRouteButton({to}: {to: string}) {
  const navigate = useNavigate()

  return (
    <button
      onClick={() => {
        void navigate(to)
      }}
      type='button'
    >
      Programmatic route
    </button>
  )
}
