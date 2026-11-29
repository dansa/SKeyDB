import {useId} from 'react'

import {FaHourglassHalf} from 'react-icons/fa6'
import {Link} from 'react-router'

import {
  getTimelineCountdown,
  getTimelineCountdownDisplay,
  type BannerEntry,
  type EventEntry,
} from '@/domain/timeline'
import {HOMEPAGE_ENDING_SOON_MS} from '@/domain/timeline-homepage'

import {BannerArtwork} from '../timeline/BannerArtwork'
import {BannerMeta, EventArt, EventMeta} from '../timeline/presentation/TimelineLedger'
import {
  getBannerArtworkSlots,
  getDisplayBanner,
  getTimelineCountdownValue,
  type TimelineEntry,
} from '../timeline/presentation/timelinePageModel'

function HomeTimer({entry, now}: {entry: TimelineEntry; now: Date}) {
  const countdown = getTimelineCountdown(entry.startDate, entry.endDate, now)
  const display = getTimelineCountdownDisplay(entry.startDate, entry.endDate, now)
  if (!countdown || !display) return null
  const urgent = countdown.label === 'Ends in' && countdown.totalMs <= HOMEPAGE_ENDING_SOON_MS
  const value = getTimelineCountdownValue(countdown, display)
  return (
    <div className='home-strip-timer' title={display.title}>
      <FaHourglassHalf aria-hidden className='home-strip-timer-icon' />
      <span className='home-strip-timer-label'>
        {urgent ? 'Ending soon' : countdown.label}
      </span>{' '}
      <span className={`home-strip-timer-value ${urgent ? 'home-strip-timer-value--urgent' : ''}`}>
        {value}
      </span>
    </div>
  )
}

export function HomeEntryStrip({entry, now}: {entry: BannerEntry | EventEntry; now: Date}) {
  const isBanner = 'type' in entry
  const title = entry.title
  const descriptionId = useId()
  return (
    <Link
      aria-describedby={descriptionId}
      aria-label={title}
      className='home-strip ui-inset-frame'
      to={`/timeline?item=${entry.id}`}
    >
      {isBanner ? <BannerStripArt banner={entry} now={now} /> : <EventStripArt event={entry} />}
      <div className='home-strip-text'>
        <span className='home-strip-title ui-title' title={title}>
          {title}
        </span>
        <div className='mt-1' id={descriptionId}>
          <div className='home-strip-meta'>
            {isBanner ? (
              <BannerMeta
                banner={getDisplayBanner(entry, now)}
                limit={2}
                now={now}
                priceMode='silver-prime'
                showPrice={false}
              />
            ) : (
              <EventMeta event={entry} now={now} priceMode='silver-prime' showPrice={false} />
            )}
          </div>
          <HomeTimer entry={entry} now={now} />
        </div>
      </div>
    </Link>
  )
}

function BannerStripArt({banner, now}: {banner: BannerEntry; now: Date}) {
  const display = getDisplayBanner(banner, now)
  return (
    <div aria-hidden className='home-strip-art home-strip-art--banner' inert>
      <BannerArtwork
        customArt={display.customArt}
        emphasizeAwakener
        featured={display.featured}
        linkedPresentation={display.linkedPresentation}
        poolSlots={getBannerArtworkSlots(display)}
        title={display.title}
      />
    </div>
  )
}

function EventStripArt({event}: {event: EventEntry}) {
  return (
    <div aria-hidden className='home-strip-art home-strip-art--event' inert>
      <EventArt className='absolute inset-0' event={event} surface='detail' />
      <div className='home-strip-event-scrim' />
    </div>
  )
}
