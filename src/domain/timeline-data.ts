import {z} from 'zod'

import rawBanners from '@/data/timeline/banners.json'
import rawEvents from '@/data/timeline/events.json'
import rawPatches from '@/data/timeline/patches.json'

import {getAwakeners} from './awakeners'
import {
  BANNER_RULE_PROFILES,
  BANNER_TAGS,
  BANNER_TYPES,
  EVENT_CATEGORIES,
  normalizeEventCategory,
  parseGameDate,
  TIMELINE_PATCH_KINDS,
  type BannerEntry,
  type EventEntry,
  type TimelinePatch,
} from './timeline'
import {
  resolveTimelineBannerDerivedPool,
  resolveTimelineBannerPoolSlots,
  resolveTimelineBannerUnit,
  type DerivedPoolInput,
  type DerivedPoolSlotInput,
  type FeaturedInput,
  type PoolSlotInput,
} from './timeline-banner-pools'
import {getWheels} from './wheels'

interface BannerInput {
  id: string
  title: string
  type: BannerEntry['type']
  tags?: BannerEntry['tags']
  description?: string
  dailySchedule?: DailyScheduleInput[]
  dailyOffBannerPools?: Record<string, FeaturedInput[]>
  rulesProfile?: BannerEntry['rulesProfile']
  rateUpGroups?: BannerEntry['rateUpGroups']
  startDate: string
  endDate: string
  featured?: FeaturedInput[]
  poolSlots?: PoolSlotInput[]
  realmPools?: {realmId: string; awakeners: string[]; wheels: string[]}[]
  derivedPool?: DerivedPoolInput
  customArt?: string
  customTags?: string[]
  pinned?: boolean
  pricing?: string
  preliminary?: boolean
  linkedPresentation?: BannerEntry['linkedPresentation']
  related?: string[]
  homepage?: boolean
}

interface DailyScheduleInput {
  day: number
  offBanner?: FeaturedInput[]
  offBannerPoolKeys?: string[]
  featured: FeaturedInput[]
}

const nonEmptyStringSchema = z.string().trim().min(1)
const gameDateSchema = z.string().regex(/^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}$/)
const TIMELINE_DAY_MS = 24 * 60 * 60 * 1000

const featuredInputSchema: z.ZodType<FeaturedInput> = z.union([
  nonEmptyStringSchema,
  z.object({
    name: nonEmptyStringSchema,
    kind: z.enum(['awakener', 'wheel', 'wheel-auto', 'posse', 'placeholder']).optional(),
    customArt: nonEmptyStringSchema.optional(),
    realmId: nonEmptyStringSchema.optional(),
    detailLink: z.boolean().optional(),
  }),
])

const poolSlotInputSchema: z.ZodType<PoolSlotInput> = z.object({
  pool: z.array(featuredInputSchema).min(1),
  label: nonEmptyStringSchema.optional(),
  linked: z.boolean().optional(),
  count: z.number().int().positive().optional(),
})

const derivedPoolSlotInputSchema: z.ZodType<DerivedPoolSlotInput> = z
  .object({
    availabilityTypes: z.array(nonEmptyStringSchema).optional(),
    count: z.number().int().positive().optional(),
    excludeNames: z.array(nonEmptyStringSchema).optional(),
    gender: nonEmptyStringSchema.optional(),
    kind: z.enum(['awakener', 'wheel']),
    label: nonEmptyStringSchema.optional(),
    limitedAwakenerType: nonEmptyStringSchema.optional(),
    linked: z.boolean().optional(),
  })
  .superRefine((slot, ctx) => {
    if (slot.linked && slot.kind !== 'awakener') {
      ctx.addIssue({
        code: 'custom',
        path: ['linked'],
        message: 'Only awakener derived slots can link to matching wheels.',
      })
    }
  })

const dailyScheduleInputSchema: z.ZodType<DailyScheduleInput> = z.object({
  day: z.number().int().positive(),
  featured: z.array(featuredInputSchema).min(1),
  offBanner: z.array(featuredInputSchema).min(1).optional(),
  offBannerPoolKeys: z.array(nonEmptyStringSchema).min(1).optional(),
})

const rewardItemSchema = z.object({
  name: nonEmptyStringSchema,
  amount: nonEmptyStringSchema.optional(),
  itemId: z.number().int().positive().optional(),
  cosmetic: z.enum(['avatar', 'emote']).optional(),
})
const missionTracksSchema = z.object({
  standard: z.array(rewardItemSchema).min(1),
  premium: z.array(rewardItemSchema).min(1).optional(),
  dropRoll: z
    .array(rewardItemSchema.extend({chancePercent: z.number().int().positive().max(100)}))
    .min(2)
    .refine((items) => items.reduce((total, {chancePercent}) => total + chancePercent, 0) === 100, {
      message: 'A drop roll must total 100%.',
    })
    .optional(),
})
const missionRewardSchema = z.union([
  missionTracksSchema.extend({label: nonEmptyStringSchema}).strict(),
  missionTracksSchema.extend({silverPrimeExtracted: z.number().int().positive()}).strict(),
])

const rewardGroupSchema = z.object({
  title: nonEmptyStringSchema.optional(),
  price: nonEmptyStringSchema.optional(),
  summaryCount: z.number().int().positive().optional(),
  note: z.string().optional(),
  layout: z.literal('days').optional(),
  choiceCount: z.number().int().positive().optional(),
  items: z.array(rewardItemSchema).min(1),
  claims: z
    .array(z.object({label: nonEmptyStringSchema, items: z.array(rewardItemSchema).min(1)}))
    .min(1)
    .optional(),
})

const derivedPoolInputSchema: z.ZodType<DerivedPoolInput> = z
  .object({
    availabilityTypes: z.array(nonEmptyStringSchema).optional(),
    awakenerSlots: z.number().int().nonnegative().optional(),
    gender: nonEmptyStringSchema.optional(),
    excludeNames: z.array(nonEmptyStringSchema).optional(),
    linkedPairs: z.boolean().optional(),
    limitedAwakenerType: nonEmptyStringSchema.optional(),
    slots: z.array(derivedPoolSlotInputSchema).min(1).optional(),
    slotCount: z.number().int().positive().optional(),
    wheelSlots: z.number().int().nonnegative().optional(),
  })
  .superRefine((pool, ctx) => {
    if (
      pool.slots &&
      (pool.awakenerSlots !== undefined ||
        pool.gender !== undefined ||
        pool.linkedPairs !== undefined ||
        pool.limitedAwakenerType !== undefined ||
        pool.slotCount !== undefined ||
        pool.wheelSlots !== undefined)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['slots'],
        message:
          'Derived bucket slots cannot be combined with legacy slot-count, type, gender, or linked-pair fields.',
      })
    }
  })

const bannerInputSchema: z.ZodType<BannerInput> = z
  .object({
    id: nonEmptyStringSchema,
    title: nonEmptyStringSchema,
    type: z.enum(BANNER_TYPES),
    tags: z.array(z.enum(BANNER_TAGS)).optional(),
    description: z.string().optional(),
    dailySchedule: z.array(dailyScheduleInputSchema).optional(),
    dailyOffBannerPools: z
      .record(nonEmptyStringSchema, z.array(featuredInputSchema).min(1))
      .optional(),
    rulesProfile: z.enum(BANNER_RULE_PROFILES).optional(),
    rateUpGroups: z
      .array(
        z.object({
          kind: z.enum(['awakener', 'wheel']),
          options: z
            .array(
              z.object({
                title: nonEmptyStringSchema,
                rateUp: nonEmptyStringSchema,
                offBanner: z.array(nonEmptyStringSchema).min(1).optional(),
              }),
            )
            .min(1),
          sharedOffBanner: z.array(nonEmptyStringSchema).min(1).optional(),
        }),
      )
      .min(1)
      .optional(),
    startDate: gameDateSchema,
    endDate: gameDateSchema,
    featured: z.array(featuredInputSchema).optional(),
    poolSlots: z.array(poolSlotInputSchema).optional(),
    realmPools: z
      .array(
        z.object({
          realmId: z.enum(['CHAOS', 'AEQUOR', 'CARO', 'ULTRA']),
          awakeners: z.array(nonEmptyStringSchema).min(1),
          wheels: z.array(nonEmptyStringSchema).min(1),
        }),
      )
      .min(1)
      .refine(
        (pools) => new Set(pools.map(({realmId}) => realmId)).size === pools.length,
        'Each realm can only appear once.',
      )
      .optional(),
    derivedPool: derivedPoolInputSchema.optional(),
    customArt: nonEmptyStringSchema.optional(),
    customTags: z.array(nonEmptyStringSchema).optional(),
    pinned: z.boolean().optional(),
    pricing: nonEmptyStringSchema.optional(),
    preliminary: z.boolean().optional(),
    linkedPresentation: z.enum(['expanded', 'alternating', 'paired']).optional(),
    related: z.array(nonEmptyStringSchema).optional(),
    homepage: z.boolean().optional(),
  })
  .superRefine((banner, ctx) => {
    const poolFields = (['poolSlots', 'derivedPool', 'realmPools'] as const).filter(
      (field) => banner[field] !== undefined,
    )
    if (poolFields.length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: [poolFields[1]],
        message: 'Use only one of poolSlots, derivedPool, or realmPools.',
      })
    }
    if (
      banner.linkedPresentation !== undefined &&
      banner.linkedPresentation !== 'expanded' &&
      !banner.derivedPool &&
      !banner.poolSlots
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['linkedPresentation'],
        message: 'Alternating linked presentation requires pool slots.',
      })
    }
    if (banner.type === 'daily' && !banner.dailySchedule) {
      ctx.addIssue({
        code: 'custom',
        path: ['dailySchedule'],
        message: 'Daily banners must include a dailySchedule.',
      })
    }
    if (banner.dailySchedule && banner.type !== 'daily') {
      ctx.addIssue({
        code: 'custom',
        path: ['dailySchedule'],
        message: 'dailySchedule is only supported on daily banners.',
      })
    }
    if (
      (banner.dailyOffBannerPools || banner.rulesProfile === 'split-daily') &&
      !banner.dailySchedule
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['dailySchedule'],
        message: 'Shared daily pools and split daily rules require a daily schedule.',
      })
    }
    if (banner.dailySchedule) {
      const startMs = new Date(parseGameDate(banner.startDate)).getTime()
      const endMs = new Date(parseGameDate(banner.endDate)).getTime()
      const exactDaySpan = (endMs - startMs) / TIMELINE_DAY_MS
      const expectedLength = Math.round(exactDaySpan)

      if (!Number.isInteger(exactDaySpan) || exactDaySpan <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['dailySchedule'],
          message: 'Daily banner date span must be a positive whole number of days.',
        })
      } else if (banner.dailySchedule.length !== expectedLength) {
        ctx.addIssue({
          code: 'custom',
          path: ['dailySchedule'],
          message: `Daily banner schedule must contain ${expectedLength.toString()} entries for its date span.`,
        })
      }

      banner.dailySchedule.forEach((scheduleEntry, index) => {
        const expectedDay = index + 1
        if (scheduleEntry.day !== expectedDay) {
          ctx.addIssue({
            code: 'custom',
            path: ['dailySchedule', index, 'day'],
            message: `Daily schedule day must be ${expectedDay.toString()}.`,
          })
        }
        validateDailyOffBannerPools(scheduleEntry, banner, index, ctx)
      })
    }
  })

function validateDailyOffBannerPools(
  day: DailyScheduleInput,
  banner: BannerInput,
  index: number,
  ctx: z.RefinementCtx,
) {
  const path = ['dailySchedule', index, 'offBannerPoolKeys']
  if (day.offBanner && day.offBannerPoolKeys) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: 'Use either inline or shared daily pools, not both.',
    })
  }
  const keys = day.offBannerPoolKeys ?? []
  if (
    keys.length !== new Set(keys).size ||
    keys.some((key) => !Object.hasOwn(banner.dailyOffBannerPools ?? {}, key))
  ) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: 'Daily pool keys must name distinct shared pools.',
    })
  }
  if (banner.rulesProfile === 'split-daily') {
    const offBanner =
      day.offBanner ?? keys.flatMap((key) => banner.dailyOffBannerPools?.[key] ?? [])
    const kindOf = (entry: FeaturedInput) => (typeof entry === 'string' ? undefined : entry.kind)
    const rateUpKinds = day.featured.map(kindOf)
    const offBannerKinds = offBanner.map(kindOf)
    if (
      rateUpKinds.length !== 2 ||
      !rateUpKinds.includes('awakener') ||
      !rateUpKinds.includes('wheel') ||
      !offBannerKinds.includes('awakener') ||
      !offBannerKinds.includes('wheel') ||
      offBannerKinds.some((kind) => kind !== 'awakener' && kind !== 'wheel')
    ) {
      ctx.addIssue({
        code: 'custom',
        path,
        message:
          'Split daily banners need an Awakener and Wheel rate-up and separate typed off-banner pools.',
      })
    }
  }
}

const eventInputSchema: z.ZodType<EventInput> = z.object({
  id: nonEmptyStringSchema,
  title: nonEmptyStringSchema,
  category: z.enum(EVENT_CATEGORIES).optional(),
  description: z.string().optional(),
  startDate: gameDateSchema,
  endDate: gameDateSchema,
  pinned: z.boolean().optional(),
  featured: z.union([featuredInputSchema, z.array(featuredInputSchema)]).optional(),
  customArt: nonEmptyStringSchema.optional(),
  pricing: nonEmptyStringSchema.optional(),
  preliminary: z.boolean().optional(),
  rerun: z.boolean().optional(),
  artVariants: z
    .object({
      card: nonEmptyStringSchema,
      detail: nonEmptyStringSchema,
    })
    .optional(),
  rewards: z.array(rewardGroupSchema).optional(),
  missions: z.array(missionRewardSchema).min(1).optional(),
  keyDates: z
    .array(
      z.object({
        label: nonEmptyStringSchema,
        date: gameDateSchema,
      }),
    )
    .optional(),
  related: z.array(nonEmptyStringSchema).optional(),
  homepage: z.boolean().optional(),
})

interface EventInput {
  id: string
  title: string
  category?: EventEntry['category']
  description?: string
  startDate: string
  endDate: string
  pinned?: boolean
  featured?: FeaturedInput | FeaturedInput[]
  customArt?: string
  pricing?: string
  preliminary?: boolean
  rerun?: boolean
  artVariants?: {card: string; detail: string}
  rewards?: EventEntry['rewards']
  missions?: EventEntry['missions']
  keyDates?: EventEntry['keyDates']
  related?: string[]
  homepage?: boolean
}

const timelineEventAssets = import.meta.glob<string>('../assets/events/*', {
  eager: true,
  import: 'default',
})

const timelineBannerAssets = import.meta.glob<string>('../assets/banners/*', {
  eager: true,
  import: 'default',
})

const timelineHomeAssets = import.meta.glob<string>('../assets/home/*', {
  eager: true,
  import: 'default',
})

function cleanDescription(desc: string | undefined): string | undefined {
  if (!desc) return desc
  return desc.replace(/ *\n */g, '\n').trim()
}

function resolveBundledEventAsset(value: string): string | undefined {
  const normalized = value.replace(/^\/+/, '')
  if (!normalized.startsWith('events/')) return undefined
  const fileName = normalized.slice('events/'.length)
  return timelineEventAssets[`../assets/events/${fileName}`]
}

function resolveBundledBannerAsset(value: string): string | undefined {
  const normalized = value.replace(/^\/+/, '')
  if (!normalized.startsWith('banners/')) return undefined
  const fileName = normalized.slice('banners/'.length)
  return timelineBannerAssets[`../assets/banners/${fileName}`]
}

function resolveBundledHomeAsset(value: string): string | undefined {
  const normalized = value.replace(/^\/+/, '')
  if (!normalized.startsWith('home/')) return undefined
  const fileName = normalized.slice('home/'.length)
  return timelineHomeAssets[`../assets/home/${fileName}`]
}

function resolveCustomArt(value: string | undefined): string | undefined {
  if (!value) return undefined
  if (value.startsWith('http://') || value.startsWith('https://')) return value
  if (value.startsWith('/events/')) return resolveBundledEventAsset(value)
  if (value.startsWith('/banners/')) return resolveBundledBannerAsset(value)
  if (value.startsWith('/')) return value
  return undefined
}

const bannerPoolResolutionContext = {
  awakeners: getAwakeners(),
  resolveCustomArt,
  wheels: getWheels(),
}

function resolveUnit(input: FeaturedInput) {
  return resolveTimelineBannerUnit(input, bannerPoolResolutionContext)
}

function resolveFeaturedList(input: FeaturedInput | FeaturedInput[]) {
  return (Array.isArray(input) ? input : [input]).map(resolveUnit)
}

function resolvePoolSlots(input: PoolSlotInput[]) {
  return resolveTimelineBannerPoolSlots(input, bannerPoolResolutionContext)
}

function resolveDerivedPool(input: DerivedPoolInput, bannerId: string, startDate: string) {
  return resolveTimelineBannerDerivedPool(input, bannerId, {
    ...bannerPoolResolutionContext,
    // Release dates are day-only values in the game's UTC+8 calendar, not UTC days.
    releaseDateCutoff: startDate.slice(0, 10).replaceAll('/', '-'),
  })
}

function loadBanner(raw: BannerInput): BannerEntry {
  const entry: BannerEntry = {
    id: raw.id,
    title: raw.title,
    type: raw.type,
    tags: raw.tags,
    description: cleanDescription(raw.description),
    customArt: resolveCustomArt(raw.customArt),
    customTags: raw.customTags,
    pinned: raw.pinned,
    pricing: raw.pricing,
    preliminary: raw.preliminary,
    rulesProfile: raw.rulesProfile,
    linkedPresentation: raw.linkedPresentation,
    related: raw.related,
    homepage: raw.homepage,
    startDate: parseGameDate(raw.startDate),
    endDate: parseGameDate(raw.endDate),
  }
  if (raw.featured) {
    entry.featured = raw.featured.map(resolveUnit)
  }
  if (raw.rateUpGroups) {
    entry.rateUpGroups = raw.rateUpGroups
    entry.featured ??= raw.rateUpGroups.flatMap(({kind, options}) =>
      options.map(({rateUp}) => ({kind, name: rateUp})),
    )
  }
  if (raw.dailySchedule) {
    const pools = new Map(
      Object.entries(raw.dailyOffBannerPools ?? {}).map(([key, units]) => [
        key,
        units.map(resolveUnit),
      ]),
    )
    entry.dailySchedule = raw.dailySchedule.map(
      ({day, featured, offBanner, offBannerPoolKeys}) => ({
        day,
        featured: featured.map(resolveUnit),
        offBanner:
          offBannerPoolKeys?.flatMap((key) => pools.get(key) ?? []) ?? offBanner?.map(resolveUnit),
      }),
    )
  }
  if (raw.poolSlots) {
    entry.poolSlots = resolvePoolSlots(raw.poolSlots)
  }
  if (raw.realmPools) {
    entry.realmPools = raw.realmPools.map(({realmId, awakeners, wheels}) => ({
      realmId,
      awakeners: awakeners.map((name) => resolveUnit({name, kind: 'awakener'})),
      wheels: wheels.map((name) => resolveUnit({name, kind: 'wheel'})),
    }))
  }
  if (raw.derivedPool) {
    entry.poolSlots = resolveDerivedPool(raw.derivedPool, raw.id, raw.startDate)
  }
  return entry
}

function loadEvent(raw: EventInput): EventEntry {
  const artVariants = raw.artVariants
    ? {
        card: resolveBundledEventAsset(raw.artVariants.card),
        detail: resolveBundledEventAsset(raw.artVariants.detail),
      }
    : undefined
  if (artVariants && (!artVariants.card || !artVariants.detail)) {
    throw new Error(`Timeline event "${raw.id}" has missing bundled card or detail art`)
  }

  const entry: EventEntry = {
    id: raw.id,
    title: raw.title,
    description: cleanDescription(raw.description),
    startDate: parseGameDate(raw.startDate),
    endDate: parseGameDate(raw.endDate),
    category: normalizeEventCategory(raw.category),
    pinned: raw.pinned,
    preliminary: raw.preliminary,
    customArt: resolveCustomArt(raw.customArt),
    pricing: raw.pricing,
    rerun: raw.rerun,
    artVariants,
    rewards: raw.rewards,
    missions: raw.missions,
    keyDates: raw.keyDates?.map((keyDate) => ({...keyDate, date: parseGameDate(keyDate.date)})),
    related: raw.related,
    homepage: raw.homepage,
  }
  if (raw.featured) {
    entry.featured = resolveFeaturedList(raw.featured)
  }
  return entry
}

export function loadTimelineBanners(input: unknown): BannerEntry[] {
  return z.array(bannerInputSchema).parse(input).map(loadBanner)
}

export function loadTimelineEvents(input: unknown): EventEntry[] {
  return z.array(eventInputSchema).parse(input).map(loadEvent)
}

const patchHomeArtInputSchema = z.object({
  src: nonEmptyStringSchema,
  focus: nonEmptyStringSchema.optional(),
  copySide: z.enum(['left', 'right']).optional(),
})

const patchInputSchema = z
  .object({
    id: nonEmptyStringSchema,
    title: nonEmptyStringSchema,
    kind: z.enum(TIMELINE_PATCH_KINDS),
    date: gameDateSchema,
    endDate: gameDateSchema.optional(),
    launchNote: nonEmptyStringSchema.optional(),
    homeArt: patchHomeArtInputSchema.optional(),
  })
  .refine(({date, endDate}) => !endDate || parseGameDate(endDate) > parseGameDate(date), {
    path: ['endDate'],
    message: 'The campaign end must be after the patch date.',
  })

export function loadTimelinePatches(input: unknown): TimelinePatch[] {
  return z
    .array(patchInputSchema)
    .parse(input)
    .map(({date, endDate, homeArt, ...patch}) => {
      const resolvedHomeArt = homeArt ? resolveBundledHomeAsset(homeArt.src) : undefined
      if (homeArt && !resolvedHomeArt) {
        throw new Error(`Timeline patch "${patch.id}" has missing bundled home art`)
      }
      return {
        ...patch,
        date: parseGameDate(date),
        ...(endDate ? {endDate: parseGameDate(endDate)} : {}),
        ...(homeArt && resolvedHomeArt
          ? {
              homeArt: {
                src: resolvedHomeArt,
                focus: homeArt.focus ?? '50% 50%',
                copySide: homeArt.copySide ?? 'left',
              },
            }
          : {}),
      }
    })
}

export function validateTimelineLinks(entries: Pick<EventEntry, 'id' | 'related'>[]): void {
  const ids = new Set<string>()
  for (const {id} of entries) {
    if (ids.has(id)) throw new Error(`Duplicate timeline ID "${id}"`)
    ids.add(id)
  }
  for (const entry of entries) {
    for (const id of entry.related ?? []) {
      if (!ids.has(id)) throw new Error(`Timeline entry "${entry.id}" links to missing ID "${id}"`)
    }
  }
}

export const timelineBanners: BannerEntry[] = loadTimelineBanners(rawBanners)
export const timelineEvents: EventEntry[] = loadTimelineEvents(rawEvents)
export const timelinePatches: TimelinePatch[] = loadTimelinePatches(rawPatches)
validateTimelineLinks([...timelineBanners, ...timelineEvents])
