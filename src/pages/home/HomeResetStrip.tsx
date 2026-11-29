import {getDzoneSeasonSummaries} from '@/domain/dzone'

import {getTimelineDZoneSummary} from '../timeline/timelineDZoneSummary'

const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS
const GAME_RESET_HOUR_UTC = 1 // 09:00 UTC+8 year-round
const localResetTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function getUpcomingResets(now: Date) {
  const timestamp = now.getTime()
  const todayAtReset = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    GAME_RESET_HOUR_UTC,
  )
  const daily = new Date(todayAtReset > timestamp ? todayAtReset : todayAtReset + DAY_MS)
  // Count from the next daily reset so a Monday reset advances a full week at rollover.
  const daysUntilMonday = (8 - daily.getUTCDay()) % 7
  const weekly = new Date(daily.getTime() + daysUntilMonday * DAY_MS)

  // The outgoing D-Zone season can close two seconds before the reset minute.
  const currentMinute = new Date(Math.floor(timestamp / MINUTE_MS) * MINUTE_MS)
  const dzone = getTimelineDZoneSummary(currentMinute)
  const seasonReset = dzone.resetDate
  const dzoneReset =
    seasonReset && Date.parse(seasonReset) > timestamp
      ? seasonReset
      : getDzoneSeasonSummaries().find(({start}) => Date.parse(start) > timestamp)?.start

  return [
    {label: 'Daily', at: daily},
    {label: 'Weekly', at: weekly},
    {
      label: 'D-Zone',
      realm: dzone.realm && !dzone.note ? dzone.name.replace(/ Ring$/, '') : undefined,
      at: dzoneReset ? new Date(dzoneReset) : undefined,
    },
  ]
}

function formatTimeUntil(at: Date, now: Date): string {
  const totalMinutes = Math.ceil((at.getTime() - now.getTime()) / MINUTE_MS)
  const totalHours = Math.floor(totalMinutes / 60)
  const days = Math.floor(totalHours / 24)
  if (days > 0) return `${String(days)}d ${String(totalHours % 24)}h`

  const minutes = `${String(totalMinutes % 60)}m`
  return totalHours > 0 ? `${String(totalHours)}h ${minutes}` : minutes
}

export function HomeResetStrip({now}: {now: Date}) {
  return (
    <section aria-labelledby='home-resets-title' className='home-resets'>
      <div className='home-resets-heading'>
        <h2 id='home-resets-title'>Next resets</h2>
        <span className='home-resets-local'>Local time</span>
      </div>
      <dl className='home-resets-list'>
        {getUpcomingResets(now).map(({label, realm, at}) => (
          <div className='home-reset' key={label}>
            <dt>
              {label} {realm ? <span className='home-reset-realm'>({realm})</span> : null}
            </dt>
            <dd>
              {at ? (
                <>
                  <span className='home-reset-countdown'>{formatTimeUntil(at, now)}</span>{' '}
                  <time dateTime={at.toISOString()}>{localResetTime.format(at)}</time>
                </>
              ) : (
                <span>Schedule pending</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
