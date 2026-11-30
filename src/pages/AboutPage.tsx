import type {IconType} from 'react-icons'
import {FaDiscord, FaGithub, FaGlobe, FaRegEnvelope, FaRightLeft, FaXTwitter} from 'react-icons/fa6'
import {Link} from 'react-router'

import {communityLinks, skeydbDiscordContactUrl, skeydbUpdates} from './home/communityLinks'

type AboutLink = {
  name: string
  description: string
  icon: IconType
} & ({href: string; to?: never} | {to: string; href?: never})

const projectLinks: AboutLink[] = [
  {
    name: 'Email SKeyDB',
    href: 'mailto:skeydb@dansa.dev?subject=SKeyDB%20feedback',
    description: 'Send bug reports, corrections, or suggestions to skeydb@dansa.dev.',
    icon: FaRegEnvelope,
  },
  {
    name: 'GitHub',
    href: 'https://github.com/dansa/SKeyDB',
    description: 'Browse the source code or report an issue.',
    icon: FaGithub,
  },
  {...skeydbUpdates, icon: FaXTwitter},
  {
    name: 'Contact Fjant',
    href: skeydbDiscordContactUrl,
    description: 'Message the maintainer on Discord.',
    icon: FaDiscord,
  },
  {
    name: 'Transfer saved data from GitHub Pages',
    to: '/migrate',
    description: 'Bring saved teams and collection data to skeydb.com.',
    icon: FaRightLeft,
  },
]

const communityIcons = {discord: FaDiscord, site: FaGlobe, x: FaXTwitter}
const communityResources = communityLinks.map((link) => ({
  ...link,
  icon: communityIcons[link.kind],
}))

const sectionTitleClass = 'ui-title text-[1.15rem] text-amber-50'
const resourceLinkClass =
  'text-link inline-flex min-h-10 items-center text-sm font-semibold sm:min-h-0'

export function AboutPage() {
  return (
    <article className='mx-auto max-w-4xl pt-3 pb-12 md:pt-7'>
      <header className='max-w-[64ch]'>
        <h1 className='ui-title text-[clamp(2rem,5vw,2.65rem)] leading-[1.08] text-amber-50'>
          About SKeyDB
        </h1>
        <p className='mt-4 text-base leading-relaxed text-slate-300'>
          SKeyDB is a fan-made database and team planner for Morimens. We built it to make it easier
          to look up skills and stats, check what’s running in-game, and share team setups with
          other players.
        </p>
      </header>

      <div className='mt-8 grid gap-7 border-y border-slate-700/45 py-6 sm:grid-cols-2 sm:gap-x-10'>
        <AboutLinkGroup links={projectLinks} title='Contact and project links' />
        <AboutLinkGroup links={communityResources} title='Community and guides' />
      </div>

      <section className='mt-7 max-w-[68ch]'>
        <h2 className={sectionTitleClass}>Acknowledgements</h2>
        <p className='mt-2.5 text-sm leading-relaxed text-slate-300'>
          Thanks to DZ-David, V, Zekiel, Ansu, Juno, Happy, Jynn, Fish, and Frosthief for helping
          build SKeyDB over the years, and to everyone who has shared feedback, reported an issue,
          or contributed to the project.
        </p>
      </section>

      <section className='mt-7 max-w-[68ch]'>
        <h2 className={sectionTitleClass}>Legal</h2>
        <p className='mt-2.5 text-sm leading-relaxed text-slate-300'>
          SKeyDB is an unofficial fan project and is not affiliated with Qookka Games. Morimens
          names, images, icons, and related game assets belong to Qookka Games and/or their
          licensors. Rights holders can reach the project contact above to request an adjustment or
          removal.
        </p>
      </section>
    </article>
  )
}

function AboutLinkGroup({links, title}: {links: AboutLink[]; title: string}) {
  return (
    <section>
      <h2 className={sectionTitleClass}>{title}</h2>
      <ul className='mt-3.5 space-y-3.5' role='list'>
        {links.map(({name, href, to, description, icon: LinkIcon}) => (
          <li className='flex items-start gap-2.5' key={to ?? href}>
            <LinkIcon aria-hidden className='mt-0.5 shrink-0 text-base text-slate-400' />
            <div className='min-w-0'>
              {to ? (
                <Link className={resourceLinkClass} to={to}>
                  {name}
                </Link>
              ) : (
                <a className={resourceLinkClass} href={href}>
                  {name}
                </a>
              )}
              <p className='mt-0.5 text-sm leading-snug text-slate-400'>{description}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
