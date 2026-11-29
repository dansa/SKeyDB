interface CommunityLink {
  name: string
  href: string
  description: string
  kind: 'discord' | 'site' | 'x'
}

export const skeydbDiscordContactUrl = 'https://discord.com/users/1280181546527096993'

const mythagLibrary = {
  name: 'Mythag Library',
  href: 'https://discord.gg/NHWAtU4RUh',
  description: 'Morimens community Discord where SKeyDB is built and discussed.',
  kind: 'discord',
} satisfies CommunityLink

const mythagHandbook = {
  name: 'Mythag Handbook',
  href: 'https://mythag.net/handbook/',
  description: 'New player handbook by Cheri and the EN community.',
  kind: 'site',
} satisfies CommunityLink

export const skeydbUpdates = {
  name: 'SKeyDB on X',
  href: 'https://x.com/skeydb',
  description: 'Website development updates from @skeydb.',
  kind: 'x',
} satisfies CommunityLink

export const communityLinks: CommunityLink[] = [
  mythagLibrary,
  mythagHandbook,
  {
    name: 'Morimens HuijiWiki',
    href: 'https://morimens.huijiwiki.com/p/1',
    description: 'Chinese community wiki with game data and resources.',
    kind: 'site',
  },
]

export const homeCommunityLinks: CommunityLink[] = [
  mythagLibrary,
  {
    name: 'Official Morimens Discord',
    href: 'https://discord.com/invite/VJhuUdHxmc',
    description: 'Official announcements and game discussion.',
    kind: 'discord',
  },
  mythagHandbook,
  skeydbUpdates,
]
