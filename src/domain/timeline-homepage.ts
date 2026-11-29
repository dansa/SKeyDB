import {getTimelineStatus, type BannerEntry, type EventEntry, type TimelinePatch} from './timeline'

export const HOMEPAGE_ENDING_SOON_MS = 72 * 60 * 60 * 1000
const HOMEPAGE_BANNER_LIMIT = 3
const HOMEPAGE_EVENT_LIMIT = 6
const HOMEPAGE_UPCOMING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

function compareHomepageEntries<T extends BannerEntry | EventEntry>(a: T, b: T, now: Date) {
  const statusA = getTimelineStatus(a.startDate, a.endDate, now)
  const statusB = getTimelineStatus(b.startDate, b.endDate, now)
  if (statusA !== statusB) return statusA === 'active' ? -1 : 1
  if (statusA === 'active') {
    return new Date(a.endDate).getTime() - new Date(b.endDate).getTime()
  }
  return new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
}

function isHomepageEligible(entry: BannerEntry | EventEntry, now: Date) {
  const status = getTimelineStatus(entry.startDate, entry.endDate, now)
  if (status === 'active') return true
  if (status !== 'upcoming') return false
  return new Date(entry.startDate).getTime() - now.getTime() <= HOMEPAGE_UPCOMING_WINDOW_MS
}

export function selectHomepageBanners(entries: BannerEntry[], now: Date): BannerEntry[] {
  const eligible = entries.filter(
    (entry) =>
      entry.type !== 'premium' && entry.homepage !== false && isHomepageEligible(entry, now),
  )
  const featured = eligible.filter((entry) => entry.homepage === true)
  const banners = featured.length
    ? featured
    : eligible.filter(
        (entry) =>
          getTimelineStatus(entry.startDate, entry.endDate, now) === 'active' &&
          isHomepageBannerFallback(entry),
      )

  return banners.sort((a, b) => compareHomepageEntries(a, b, now)).slice(0, HOMEPAGE_BANNER_LIMIT)
}

export function selectHomepageEvents(entries: EventEntry[], now: Date): EventEntry[] {
  const candidates = entries
    .filter(
      (entry) =>
        entry.homepage !== false &&
        isHomepageEligible(entry, now) &&
        (entry.homepage === true || isHomepageEventCandidate(entry)),
    )
    .sort(
      (a, b) =>
        Number(b.homepage === true) - Number(a.homepage === true) ||
        compareHomepageEntries(a, b, now),
    )

  const ending: EventEntry[] = []
  const ongoing: EventEntry[] = []
  const upcoming: EventEntry[] = []
  for (const entry of candidates) {
    if (getTimelineStatus(entry.startDate, entry.endDate, now) === 'upcoming') {
      upcoming.push(entry)
    } else if (new Date(entry.endDate).getTime() - now.getTime() <= HOMEPAGE_ENDING_SOON_MS) {
      ending.push(entry)
    } else {
      ongoing.push(entry)
    }
  }

  const groups = [ending, ongoing, upcoming]
  const ordered = groups.flat()
  // Keep each timing window represented even during busy patch weeks.
  const firstInEachGroup = groups.flatMap((group) => group.slice(0, 1))
  const selected = new Set(
    [...firstInEachGroup, ...ordered.filter((entry) => !firstInEachGroup.includes(entry))].slice(
      0,
      HOMEPAGE_EVENT_LIMIT,
    ),
  )
  return ordered.filter((entry) => selected.has(entry))
}

export function selectHomepagePatch(
  patches: TimelinePatch[],
  now: Date,
):
  | {
      patch: TimelinePatch & {homeArt: NonNullable<TimelinePatch['homeArt']>}
      status: 'upcoming' | 'active' | 'ended'
    }
  | undefined {
  const candidates = patches.filter(
    (patch): patch is TimelinePatch & {homeArt: NonNullable<TimelinePatch['homeArt']>} =>
      patch.homeArt !== undefined &&
      new Date(patch.date).getTime() - now.getTime() <= HOMEPAGE_UPCOMING_WINDOW_MS,
  )
  const patch = candidates
    .toSorted((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .at(0)
  if (!patch) return undefined

  const status =
    now < new Date(patch.date)
      ? 'upcoming'
      : patch.endDate && now >= new Date(patch.endDate)
        ? 'ended'
        : 'active'
  return {patch, status}
}

const isHomepageBannerFallback = (banner: BannerEntry) =>
  ['awaken', 'limited', 'rerun', 'combo', 'selector'].includes(banner.type) ||
  banner.tags?.includes('collab') === true

const isHomepageEventCandidate = (event: EventEntry) =>
  ['gameplay-event', 'raid', 'd-tide', 'story', 'anniversary', 'collab'].includes(
    event.category ?? 'other',
  )
