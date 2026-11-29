import {act, render, screen, within} from '@testing-library/react'
import {MemoryRouter} from 'react-router'
import {afterEach, describe, expect, it, vi} from 'vitest'

import {HomePage} from './HomePage'

vi.mock('./timeline/BannerArtwork', () => ({
  BannerArtwork: () => <div data-testid='banner-artwork' />,
}))

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <HomePage />
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.useRealTimers()
})

describe('HomePage', () => {
  it('renders the hero, store links, section rail, homepage banner, community links, and notice', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-29T17:00:00Z'))
    const {container} = renderPage()

    expect(
      screen.getByRole('heading', {level: 1, name: 'Morimens database and team builder'}),
    ).toBeInTheDocument()
    const gameLinks = within(screen.getByRole('navigation', {name: 'Get Morimens'}))
    expect(gameLinks.getByRole('link', {name: 'Official site'})).toHaveAttribute(
      'href',
      'https://morimens.qookkagames.com/',
    )
    expect(gameLinks.getByRole('link', {name: 'Steam'})).toHaveAttribute(
      'href',
      'https://store.steampowered.com/app/3052450',
    )
    expect(gameLinks.getByRole('link', {name: 'App Store'})).toHaveAttribute(
      'href',
      'https://apps.apple.com/us/app/morimens/id6447354150',
    )
    expect(gameLinks.getByRole('link', {name: 'Google Play'})).toHaveAttribute(
      'href',
      'https://play.google.com/store/apps/details?id=com.qookkagames.z1.gp.hk',
    )

    const rail = within(screen.getByRole('navigation', {name: 'Site sections'}))
    expect(screen.queryByRole('link', {name: 'Open the database →'})).not.toBeInTheDocument()
    const databaseLink = rail.getByRole('link', {name: /^Database/})
    expect(databaseLink).toHaveAttribute('href', '/database')
    expect(databaseLink).toHaveTextContent('Awakeners, wheels & relics')
    const eventsLink = rail.getByRole('link', {name: /Events/})
    expect(eventsLink).toHaveAttribute('href', '/timeline')
    expect(rail.getAllByRole('link').slice(0, 2)).toEqual([databaseLink, eventsLink])
    expect(rail.getByRole('link', {name: /^D-Zone\s*Season, enemies & alerts$/})).toHaveAttribute(
      'href',
      '/d-zone',
    )
    expect(rail.getByRole('link', {name: /Builder/})).toHaveAttribute('href', '/builder')
    expect(rail.getByRole('link', {name: /Collection/})).toHaveAttribute('href', '/collection')
    expect(rail.getByRole('link', {name: /About/})).toHaveAttribute('href', '/about')

    const banners = within(screen.getByRole('region', {name: 'Banners'}))
    expect(banners.getByRole('link', {name: 'The Long Vigil / Celestial Diadem'})).toHaveAttribute(
      'href',
      '/timeline?item=godking-duo-261130',
    )
    expect(banners.getByRole('link', {name: 'When the Galaxy Shines'})).toBeInTheDocument()
    expect(banners.queryByRole('link', {name: /Stars in Full Bloom/})).not.toBeInTheDocument()
    const events = within(screen.getByRole('region', {name: 'Events'}))
    expect(events.getByRole('link', {name: 'The Sleepless Oath'})).toHaveAccessibleDescription(
      /Anniversary Starts in /i,
    )
    expect(events.getByRole('link', {name: 'Dark Side of the Canvas'})).toHaveAccessibleDescription(
      /Gameplay Event.*Ending soon /i,
    )

    const community = within(screen.getByRole('navigation', {name: 'Community'}))
    expect(community.getByRole('link', {name: /Mythag Library/})).toHaveAttribute(
      'href',
      'https://discord.gg/NHWAtU4RUh',
    )
    expect(community.getByRole('link', {name: /Mythag Handbook/})).toHaveAttribute(
      'href',
      'https://mythag.net/handbook/',
    )
    expect(community.getByRole('link', {name: /Official Morimens Discord/})).toHaveAttribute(
      'href',
      'https://discord.com/invite/VJhuUdHxmc',
    )
    expect(community.getByRole('link', {name: /SKeyDB on X/})).toHaveAttribute(
      'href',
      'https://x.com/skeydb',
    )
    expect(screen.queryByRole('link', {name: /Morimens HuijiWiki/})).not.toBeInTheDocument()
    expect(screen.getByRole('link', {name: 'Contact @Fjant'})).toHaveAttribute(
      'href',
      'https://discord.com/users/1280181546527096993',
    )
    expect(screen.queryByText(/update ·/)).not.toBeInTheDocument()
    expect(screen.queryByText(/^Art:/)).not.toBeInTheDocument()

    expect(screen.getByText(/SKeyDB is an unofficial fan project/)).toBeInTheDocument()
    expect(container.querySelector('.home-hero-art')).toBeInTheDocument()
  })

  it('previews the featured raid in the anniversary lineup and leaves the login event to Timeline', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-29T17:00:00Z'))
    renderPage()

    const events = within(screen.getByRole('region', {name: 'Events'}))
    const raid = events.getByRole('link', {name: 'End of the Astral Sea'})
    expect(raid).toHaveAttribute('href', '/timeline?item=end-astral-sea-261207')
    expect(raid).toHaveAccessibleDescription(/Raid Starts in /i)
    expect(events.queryByRole('link', {name: 'Beyond the Starry Nights'})).not.toBeInTheDocument()
  })

  it('advances the daily and weekly resets at the shared Monday rollover', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T00:59:30Z'))
    renderPage()

    const resets = within(screen.getByRole('region', {name: 'Next resets'}))
    const times = () => resets.getAllByRole('time').map((time) => time.getAttribute('datetime'))
    expect(times()).toEqual([
      '2026-11-30T01:00:00.000Z',
      '2026-11-30T01:00:00.000Z',
      '2026-12-07T01:00:00.000Z',
    ])
    expect(resets.getAllByText('1m')).toHaveLength(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })

    expect(times()).toEqual([
      '2026-12-01T01:00:00.000Z',
      '2026-12-07T01:00:00.000Z',
      '2026-12-07T01:00:00.000Z',
    ])
  })

  it('keeps the known D-Zone reset visible in the gap before rollover', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-07T00:59:59Z'))
    renderPage()

    const resets = within(screen.getByRole('region', {name: 'Next resets'}))
    const dzone = resets.getByText('D-Zone', {selector: 'dt'}).parentElement
    expect(dzone).toHaveTextContent('D-Zone (Aequor)')
    expect(dzone?.querySelector('time')).toHaveAttribute('datetime', '2026-12-07T01:00:00.000Z')
    expect(dzone).toHaveTextContent('1m')
  })
})
