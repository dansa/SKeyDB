import {describe, expect, it} from 'vitest'

import type {BannerEntry, EventEntry, TimelinePatch} from './timeline'
import {selectHomepageBanners, selectHomepageEvents, selectHomepagePatch} from './timeline-homepage'

const now = new Date('2026-01-10T12:00:00Z')

function banner(
  id: string,
  startDate: string,
  endDate: string,
  extra: Partial<BannerEntry> = {},
): BannerEntry {
  return {
    id,
    title: id,
    type: 'limited',
    startDate,
    endDate,
    ...extra,
  }
}

function patch(id: string, date: string, extra: Partial<TimelinePatch> = {}): TimelinePatch {
  return {
    id,
    title: id,
    kind: 'anniversary',
    date,
    ...extra,
  }
}

function event(id: string, startDate: string, endDate: string, extra: Partial<EventEntry> = {}) {
  return {id, title: id, category: 'gameplay-event' as const, startDate, endDate, ...extra}
}

describe('selectHomepageBanners', () => {
  it('orders flagged active entries by end date, then flagged upcoming entries by start date', () => {
    const activeLate = banner('active-late', '2026-01-01T00:00:00Z', '2026-01-15T00:00:00Z', {
      homepage: true,
    })
    const activeEarly = banner('active-early', '2026-01-01T00:00:00Z', '2026-01-12T00:00:00Z', {
      homepage: true,
    })
    const upcoming = banner('upcoming', '2026-01-16T00:00:00Z', '2026-01-20T00:00:00Z', {
      homepage: true,
    })

    expect(selectHomepageBanners([activeLate, upcoming, activeEarly], now)).toEqual([
      activeEarly,
      activeLate,
      upcoming,
    ])
  })

  it('includes flagged upcoming entries within seven days and excludes later or ended entries', () => {
    const withinWindow = banner('within', '2026-01-17T12:00:00Z', '2026-01-20T00:00:00Z', {
      homepage: true,
    })
    const beyondWindow = banner('beyond', '2026-01-17T12:00:01Z', '2026-01-20T00:00:00Z', {
      homepage: true,
    })
    const ended = banner('ended', '2026-01-01T00:00:00Z', '2026-01-09T00:00:00Z', {
      homepage: true,
    })

    expect(selectHomepageBanners([beyondWindow, withinWindow, ended], now)).toEqual([withinWindow])
  })

  it('uses the eligible featured lineup and leaves both cash-only variants out', () => {
    const flagged = banner('flagged', '2026-01-01T00:00:00Z', '2026-01-12T00:00:00Z', {
      homepage: true,
    })
    const paid = banner('paid', '2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z', {
      homepage: true,
      type: 'premium',
    })
    const otherPaid = {...paid, id: 'other-paid', homepage: undefined}
    const fallback = banner('fallback', '2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z')

    expect(selectHomepageBanners([paid, fallback, flagged, otherPaid], now)).toEqual([flagged])
    expect(selectHomepageBanners([paid, otherPaid], now)).toEqual([])
  })

  it('falls back to up to three relevant active banners ordered by deadline', () => {
    const entries = [11, 12, 13, 14].map((day) =>
      banner(`banner-${String(day)}`, '2026-01-01T00:00:00Z', `2026-01-${String(day)}T00:00:00Z`),
    )
    const excluded = banner('excluded', '2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z', {
      homepage: false,
    })
    const upcoming = banner('upcoming', '2026-01-12T00:00:00Z', '2026-01-15T00:00:00Z')

    expect(selectHomepageBanners([upcoming, excluded, ...entries.toReversed()], now)).toEqual(
      entries.slice(0, 3),
    )
  })
})

describe('selectHomepageEvents', () => {
  it('keeps ending, ongoing, and upcoming events represented even when more than six qualify', () => {
    const ending = Array.from({length: 6}, (_, index) =>
      event(`ending-${String(index)}`, '2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z'),
    )
    const pinnedEnding = event('pinned-ending', '2026-01-01T00:00:00Z', '2026-01-13T12:00:00Z', {
      homepage: true,
    })
    const ongoing = event('ongoing', '2026-01-01T00:00:00Z', '2026-01-13T12:00:01Z')
    const upcoming = event('upcoming', '2026-01-17T12:00:00Z', '2026-01-20T00:00:00Z')

    expect(selectHomepageEvents([upcoming, ongoing, ...ending, pinnedEnding], now)).toEqual([
      pinnedEnding,
      ...ending.slice(0, 3),
      ongoing,
      upcoming,
    ])
  })

  it('ignores ended, distant, and excluded events and allows a curated entry outside the default categories', () => {
    const curated = event('curated', '2026-01-01T00:00:00Z', '2026-01-20T00:00:00Z', {
      homepage: true,
      category: 'login',
    })
    const excluded = {...curated, id: 'excluded', category: 'raid' as const, homepage: false}
    const distant = event('distant', '2026-01-17T12:00:01Z', '2026-01-20T00:00:00Z', {
      homepage: true,
    })
    const ended = event('ended', '2026-01-01T00:00:00Z', '2026-01-09T00:00:00Z', {homepage: true})

    expect(selectHomepageEvents([excluded, distant, ended, curated], now)).toEqual([curated])
  })
})

describe('selectHomepagePatch', () => {
  const homeArt = {src: '/art.webp', focus: '50% 50%', copySide: 'left' as const}

  it('picks the latest patch with home art inside the window', () => {
    const older = patch('older', '2026-01-05T00:00:00Z', {homeArt})
    const newer = patch('newer', '2026-01-09T00:00:00Z', {homeArt})
    const withoutArt = patch('without-art', '2026-01-10T00:00:00Z')

    expect(selectHomepagePatch([withoutArt, older, newer], now)?.patch).toBe(newer)
  })

  it('ignores patches more than seven days in the future', () => {
    const future = patch('future', '2026-01-17T12:00:01Z', {homeArt})
    expect(selectHomepagePatch([future], now)).toBeUndefined()
  })

  it('reports upcoming, active, and ended statuses', () => {
    expect(
      selectHomepagePatch([patch('upcoming', '2026-01-12T00:00:00Z', {homeArt})], now)?.status,
    ).toBe('upcoming')
    expect(
      selectHomepagePatch(
        [patch('active', '2026-01-09T00:00:00Z', {endDate: '2026-01-20T00:00:00Z', homeArt})],
        now,
      )?.status,
    ).toBe('active')
    expect(
      selectHomepagePatch(
        [patch('ended', '2026-01-01T00:00:00Z', {endDate: '2026-01-09T00:00:00Z', homeArt})],
        now,
      )?.status,
    ).toBe('ended')
  })

  it('returns undefined when no patch has home art', () => {
    expect(selectHomepagePatch([patch('plain', '2026-01-09T00:00:00Z')], now)).toBeUndefined()
  })
})
