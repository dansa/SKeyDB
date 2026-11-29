import {useMemo} from 'react'

import {
  FaApple,
  FaDiscord,
  FaGithub,
  FaGlobe,
  FaGooglePlay,
  FaSteam,
  FaXTwitter,
} from 'react-icons/fa6'
import {LuArrowUpRight, LuBookOpen} from 'react-icons/lu'
import {Link} from 'react-router'

import {getTimelineStatus} from '@/domain/timeline'
import {timelineBanners, timelineEvents, timelinePatches} from '@/domain/timeline-data'
import {
  selectHomepageBanners,
  selectHomepageEvents,
  selectHomepagePatch,
} from '@/domain/timeline-homepage'
import {DomainMigrationNotice} from '@/features/migration/DomainMigrationNotice'

import {homeCommunityLinks} from './home/communityLinks'
import {HomeEntryStrip} from './home/HomeEntryStrip'
import {HomeResetStrip} from './home/HomeResetStrip'
import {useTimelineNow} from './timeline/useTimelineNow'

import './timeline/timeline.css'
import './home/home.css'

const morimensLinks = [
  {label: 'Official site', href: 'https://morimens.qookkagames.com/', icon: FaGlobe},
  {label: 'Steam', href: 'https://store.steampowered.com/app/3052450', icon: FaSteam},
  {
    label: 'App Store',
    href: 'https://apps.apple.com/us/app/morimens/id6447354150',
    icon: FaApple,
  },
  {
    label: 'Google Play',
    href: 'https://play.google.com/store/apps/details?id=com.qookkagames.z1.gp.hk',
    icon: FaGooglePlay,
  },
]

const communityIcons = {discord: FaDiscord, site: LuBookOpen, x: FaXTwitter}

function getTimelineLiveCounts(now: Date) {
  const counts = {live: 0, upcoming: 0}
  for (const entry of [...timelineEvents, ...timelineBanners]) {
    const status = getTimelineStatus(entry.startDate, entry.endDate, now)
    if (status === 'active') counts.live += 1
    if (status === 'upcoming') counts.upcoming += 1
  }
  return counts
}

export function HomePage() {
  const now = useTimelineNow()
  const homepagePatch = useMemo(() => selectHomepagePatch(timelinePatches, now), [now])
  const banners = useMemo(() => selectHomepageBanners(timelineBanners, now), [now])
  const events = useMemo(() => selectHomepageEvents(timelineEvents, now), [now])
  const counts = useMemo(() => getTimelineLiveCounts(now), [now])
  const copySide = homepagePatch?.patch.homeArt.copySide ?? 'left'

  return (
    <>
      <section className={`home-hero home-hero--copy-${copySide} -mt-4 md:-mt-5`}>
        {homepagePatch ? (
          <div className='home-hero-media'>
            <img
              alt=''
              className='home-hero-art'
              decoding='async'
              fetchPriority='high'
              src={homepagePatch.patch.homeArt.src}
              style={{objectPosition: homepagePatch.patch.homeArt.focus}}
            />
          </div>
        ) : null}
        <div aria-hidden className='home-hero-scrim' />
        <div aria-hidden className='home-hero-mobile-scrim' />
        <div className='home-hero-inner mx-auto w-full max-w-[1240px] px-4 sm:px-5 lg:px-8'>
          <div className='home-hero-copy'>
            <h1 className='ui-title text-[clamp(1.625rem,7.8vw,1.9rem)] leading-[1.04] text-balance text-amber-50 md:text-[2.6rem]'>
              Morimens database and team builder
            </h1>
            <p className='mt-4 max-w-[34rem] text-[clamp(0.9rem,4.1vw,1rem)] leading-relaxed text-slate-300'>
              Look up awakener skills and exact stats, browse wheels and relics, and check banners
              and events. Track your collection and share teams with in-game codes.
            </p>
          </div>
        </div>
      </section>

      <nav aria-label='Site sections' className='home-rail'>
        <Link className='home-rail-cell' to='/database'>
          <span className='home-rail-name'>Database</span>
          <span className='home-rail-detail'>Awakeners, wheels &amp; relics</span>
        </Link>
        <Link className='home-rail-cell' to='/timeline'>
          <span className='home-rail-name'>Events</span>
          <span className='home-rail-detail'>
            {counts.live} live · {counts.upcoming} upcoming
          </span>
        </Link>
        <Link className='home-rail-cell' to='/d-zone'>
          <span className='home-rail-name'>D-Zone</span>
          <span className='home-rail-detail'>Season, enemies &amp; alerts</span>
        </Link>
        <Link className='home-rail-cell' to='/builder'>
          <span className='home-rail-name'>Builder</span>
          <span className='home-rail-detail'>Teams and in-game codes</span>
        </Link>
        <Link className='home-rail-cell' to='/collection'>
          <span className='home-rail-name'>Collection</span>
          <span className='home-rail-detail'>Your box, saved locally</span>
        </Link>
        <Link className='home-rail-cell' to='/about'>
          <span className='home-rail-name'>About</span>
          <span className='home-rail-detail'>Credits, contact and Discord</span>
        </Link>
      </nav>

      <HomeResetStrip now={now} />

      <DomainMigrationNotice placement='inline' routePathname='/' />

      {banners.length > 0 ? (
        <section aria-labelledby='home-banners-title' className='home-section'>
          <HomeSectionHeader
            allHref='/timeline?view=banners'
            allLabel='All banners'
            headingId='home-banners-title'
            title='Banners'
          />
          <div className='home-entry-grid home-entry-grid--banners'>
            {banners.map((banner) => (
              <HomeEntryStrip entry={banner} key={banner.id} now={now} />
            ))}
          </div>
        </section>
      ) : null}

      {events.length > 0 ? (
        <section aria-labelledby='home-events-title' className='home-section'>
          <HomeSectionHeader
            allHref='/timeline?view=events'
            allLabel='All events'
            headingId='home-events-title'
            title='Events'
          />
          <div className='home-entry-grid home-entry-grid--events'>
            {events.map((event) => (
              <HomeEntryStrip entry={event} key={event.id} now={now} />
            ))}
          </div>
        </section>
      ) : null}

      <footer className='home-footer'>
        <nav aria-labelledby='home-community-title' className='home-footer-group'>
          <h2 className='ui-title home-footer-heading' id='home-community-title'>
            Community
          </h2>
          <ul className='home-community-links' role='list'>
            {homeCommunityLinks.map((link) => {
              const LinkIcon = communityIcons[link.kind]
              return (
                <li key={link.href}>
                  <a className='home-community-link' href={link.href}>
                    <LinkIcon aria-hidden className='home-community-icon' />
                    <span>
                      <span className='home-community-name'>
                        <span>{link.name}</span>
                        <LuArrowUpRight aria-hidden className='home-community-arrow' />
                      </span>
                      <span className='home-community-description'>{link.description}</span>
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>

        <nav aria-labelledby='home-morimens-title' className='home-footer-group home-morimens'>
          <h2 className='ui-title home-footer-heading' id='home-morimens-title'>
            Get Morimens
          </h2>
          <ul className='home-morimens-links' role='list'>
            {morimensLinks.map((link) => {
              const LinkIcon = link.icon
              return (
                <li key={link.href}>
                  <a className='home-morimens-link' href={link.href}>
                    <LinkIcon aria-hidden className='text-base' />
                    <span>{link.label}</span>
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className='home-footer-details'>
          <div className='flex flex-wrap items-center gap-x-5 gap-y-2 text-sm'>
            <Link className='home-footer-link' to='/about'>
              About &amp; credits
            </Link>
            <a
              className='home-footer-link inline-flex items-center gap-1.5'
              href='https://github.com/dansa/SKeyDB'
            >
              <FaGithub aria-hidden />
              GitHub
            </a>
            <a
              className='home-footer-link inline-flex items-center gap-1.5'
              href='https://discord.com/users/fjantsa'
            >
              <FaDiscord aria-hidden />
              Contact @Fjant
            </a>
          </div>
          <p className='mt-4 max-w-[70ch] text-[0.8125rem] leading-relaxed text-slate-400'>
            SKeyDB is an unofficial fan project and is not affiliated with Qookka Games. Morimens
            names, images, icons, and related game assets belong to Qookka Games and/or their
            licensors. If you are a rights holder and want anything adjusted or removed, please
            reach out.
          </p>
        </div>
      </footer>
    </>
  )
}

function HomeSectionHeader({
  allHref,
  allLabel,
  headingId,
  title,
}: {
  allHref: string
  allLabel: string
  headingId: string
  title: string
}) {
  return (
    <div className='home-section-header'>
      <h2 className='ui-title text-[1.15rem] text-amber-50' id={headingId}>
        {title}
      </h2>
      <Link className='home-section-all' to={allHref}>
        {allLabel} <span aria-hidden>→</span>
      </Link>
    </div>
  )
}
