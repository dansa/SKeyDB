import {z} from 'zod'

import {
  normalizeAwakenerDatabaseSelection,
  normalizeAwakenerDatabaseSelectionForRecord,
  selectedEnlightenSlotSchema,
  type AwakenerDatabaseSelection,
} from './awakener-database-state'
import {type AwakenerFullRecord} from './awakeners-full'
import {DEFAULT_DATABASE_AWAKENER_TAB, type DatabaseAwakenerVisibleTab} from './database-paths'
import {clampAccountLevel} from './gameplay-math-metadata'
import {
  DEFAULT_POSSE_PREVIEW,
  normalizePossePreviewRealmMastery,
  type PossePreviewSettings,
} from './posse-preview'
import {
  getBrowserLocalStorage,
  safeStorageRead,
  safeStorageWrite,
  type StorageLike,
} from './storage'
import {clampWheelEnhanceLevel} from './wheel-enhance'

const STORAGE_KEY = 'database-detail-preferences'
const DEFAULT_PERSISTENCE_DELAY_MS = 150

const fontScaleSchema = z.enum(['small', 'medium', 'large'])
export const DATABASE_AWAKENER_DEFAULT_TAB_CHOICES = [
  'upgrades',
  'skills',
  'builds',
  'lore',
] as const satisfies readonly DatabaseAwakenerVisibleTab[]

const defaultAwakenerDetailTabSchema = z
  .enum(DATABASE_AWAKENER_DEFAULT_TAB_CHOICES)
  .nullable()
  .catch(null)
export type DatabaseDetailFontScale = z.infer<typeof fontScaleSchema>

export interface DatabaseDetailSharedPreferences {
  showTagIcons: boolean
  clickOutsideClosesPopovers: boolean
  fontScale: DatabaseDetailFontScale
  accountLevel: number
}

export interface DatabaseAwakenerDetailPreferences {
  showVisibleScaling: boolean
  defaultTab: z.infer<typeof defaultAwakenerDetailTabSchema>
  defaultSelection: AwakenerDatabaseSelection
}

export interface DatabaseWheelDetailPreferences {
  defaultEnhanceLevel: number
  expandLoreByDefault: boolean
}

export interface DatabaseDetailPreferences {
  shared: DatabaseDetailSharedPreferences
  awakener: DatabaseAwakenerDetailPreferences
  wheel: DatabaseWheelDetailPreferences
  posse: PossePreviewSettings
}

export interface DatabaseDetailPreferencesPatch {
  shared?: Partial<DatabaseDetailSharedPreferences>
  awakener?: Partial<DatabaseAwakenerDetailPreferences>
  wheel?: Partial<DatabaseWheelDetailPreferences>
  posse?: Partial<PossePreviewSettings>
}

export interface DatabaseDetailPreferencesPersistenceAdapter {
  read: () => DatabaseDetailPreferences
  write: (preferences: DatabaseDetailPreferences) => boolean
}

export interface DatabaseDetailPreferencesScheduler {
  schedule: (callback: () => void, delayMs: number) => () => void
}

export interface DatabaseDetailPreferencesRepository {
  flush: () => boolean
  getPreferences: () => DatabaseDetailPreferences
  hydrate: () => DatabaseDetailPreferences
  update: (next: DatabaseDetailPreferencesPatch) => DatabaseDetailPreferences
}

const DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES: DatabaseDetailSharedPreferences = {
  showTagIcons: true,
  clickOutsideClosesPopovers: true,
  fontScale: 'small',
  accountLevel: 50,
}

const DEFAULT_DATABASE_DETAIL_AWAKENER_PREFERENCES: DatabaseAwakenerDetailPreferences = {
  showVisibleScaling: true,
  defaultTab: null,
  defaultSelection: normalizeAwakenerDatabaseSelection(),
}

const DEFAULT_DATABASE_DETAIL_WHEEL_PREFERENCES: DatabaseWheelDetailPreferences = {
  defaultEnhanceLevel: 0,
  expandLoreByDefault: false,
}

const databaseDetailSharedPreferencesSchema = z.object({
  showTagIcons: z.boolean().default(DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES.showTagIcons),
  clickOutsideClosesPopovers: z
    .boolean()
    .default(DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES.clickOutsideClosesPopovers),
  fontScale: fontScaleSchema.default(DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES.fontScale),
  accountLevel: z.number().default(DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES.accountLevel),
})

const databaseDetailAwakenerPreferencesSchema = z.object({
  showVisibleScaling: z
    .boolean()
    .default(DEFAULT_DATABASE_DETAIL_AWAKENER_PREFERENCES.showVisibleScaling),
  defaultTab: defaultAwakenerDetailTabSchema.default(
    DEFAULT_DATABASE_DETAIL_AWAKENER_PREFERENCES.defaultTab,
  ),
  defaultSelection: z
    .object({
      awakenerLevel: z.number().optional(),
      psycheSurgeOffset: z.number().optional(),
      skillLevel: z.number().optional(),
      selectedEnlightenSlot: selectedEnlightenSlotSchema.optional(),
      soulforgeLevel: z.number().optional(),
      gnosticPotentialLevel: z.number().optional(),
    })
    .default(DEFAULT_DATABASE_DETAIL_AWAKENER_PREFERENCES.defaultSelection),
})

const databaseDetailWheelPreferencesSchema = z.object({
  defaultEnhanceLevel: z
    .number()
    .default(DEFAULT_DATABASE_DETAIL_WHEEL_PREFERENCES.defaultEnhanceLevel),
  expandLoreByDefault: z
    .boolean()
    .default(DEFAULT_DATABASE_DETAIL_WHEEL_PREFERENCES.expandLoreByDefault),
})

const databaseDetailPreferencesSchema = z.object({
  shared: databaseDetailSharedPreferencesSchema.default(DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES),
  awakener: databaseDetailAwakenerPreferencesSchema.default(
    DEFAULT_DATABASE_DETAIL_AWAKENER_PREFERENCES,
  ),
  wheel: databaseDetailWheelPreferencesSchema.default(DEFAULT_DATABASE_DETAIL_WHEEL_PREFERENCES),
  posse: z
    .object({
      primordiaChaos: z.boolean().default(false).catch(false),
      pureRealm: z.boolean().default(false).catch(false),
      realmMastery: z.number().default(0).catch(0),
    })
    .default(DEFAULT_POSSE_PREVIEW)
    .catch(DEFAULT_POSSE_PREVIEW),
})

export const DEFAULT_DATABASE_DETAIL_PREFERENCES: DatabaseDetailPreferences = {
  shared: DEFAULT_DATABASE_DETAIL_SHARED_PREFERENCES,
  awakener: DEFAULT_DATABASE_DETAIL_AWAKENER_PREFERENCES,
  wheel: DEFAULT_DATABASE_DETAIL_WHEEL_PREFERENCES,
  posse: DEFAULT_POSSE_PREVIEW,
}

function extractLegacyPreferences(input: Record<string, unknown>) {
  return {
    shared: {
      showTagIcons: input.showTagIcons,
      clickOutsideClosesPopovers: input.clickOutsideClosesPopovers,
      fontScale: input.fontScale,
      accountLevel: input.accountLevel,
    },
    awakener: {
      showVisibleScaling: input.showVisibleScaling,
      defaultTab: input.defaultAwakenerDetailTab,
      defaultSelection: input.defaultSelection,
    },
    wheel: {
      defaultEnhanceLevel: input.defaultWheelEnhanceLevel,
      expandLoreByDefault: input.expandWheelLoreByDefault,
    },
  }
}

export function normalizeDatabaseDetailPreferences(input: unknown = {}): DatabaseDetailPreferences {
  const rawInput = typeof input === 'object' && input ? (input as Record<string, unknown>) : {}
  const parsed = databaseDetailPreferencesSchema.parse(
    'shared' in rawInput || 'awakener' in rawInput || 'wheel' in rawInput || 'posse' in rawInput
      ? rawInput
      : extractLegacyPreferences(rawInput),
  )

  return {
    shared: {
      showTagIcons: parsed.shared.showTagIcons,
      clickOutsideClosesPopovers: parsed.shared.clickOutsideClosesPopovers,
      fontScale: parsed.shared.fontScale,
      accountLevel: clampAccountLevel(parsed.shared.accountLevel),
    },
    awakener: {
      showVisibleScaling: parsed.awakener.showVisibleScaling,
      defaultTab: parsed.awakener.defaultTab,
      defaultSelection: normalizeAwakenerDatabaseSelection(parsed.awakener.defaultSelection),
    },
    wheel: {
      defaultEnhanceLevel: clampWheelEnhanceLevel(parsed.wheel.defaultEnhanceLevel),
      expandLoreByDefault: parsed.wheel.expandLoreByDefault,
    },
    posse: {
      ...parsed.posse,
      realmMastery: normalizePossePreviewRealmMastery(parsed.posse.realmMastery),
    },
  }
}

export function mergeDatabaseDetailPreferences(
  current: DatabaseDetailPreferences,
  next: DatabaseDetailPreferencesPatch,
): DatabaseDetailPreferences {
  return normalizeDatabaseDetailPreferences({
    shared: {
      ...current.shared,
      ...(next.shared ?? {}),
    },
    awakener: {
      ...current.awakener,
      ...(next.awakener ?? {}),
      defaultSelection: next.awakener?.defaultSelection ?? current.awakener.defaultSelection,
    },
    wheel: {
      ...current.wheel,
      ...(next.wheel ?? {}),
    },
    posse: {
      ...current.posse,
      ...next.posse,
    },
  })
}

function arePreferenceValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') {
    return false
  }

  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord)
  const rightKeys = Object.keys(rightRecord)
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key) => key in rightRecord && arePreferenceValuesEqual(leftRecord[key], rightRecord[key]),
    )
  )
}

export function readDatabaseDetailPreferences(
  storage: StorageLike | null = getBrowserLocalStorage(),
): DatabaseDetailPreferences {
  const raw = safeStorageRead(storage, STORAGE_KEY)
  if (!raw) {
    return DEFAULT_DATABASE_DETAIL_PREFERENCES
  }

  try {
    return normalizeDatabaseDetailPreferences(JSON.parse(raw))
  } catch {
    return DEFAULT_DATABASE_DETAIL_PREFERENCES
  }
}

export function writeDatabaseDetailPreferences(
  next: DatabaseDetailPreferencesPatch,
  storage: StorageLike | null = getBrowserLocalStorage(),
): boolean {
  const normalized = mergeDatabaseDetailPreferences(readDatabaseDetailPreferences(storage), next)

  return safeStorageWrite(storage, STORAGE_KEY, JSON.stringify(normalized))
}

export function createDatabaseDetailPreferencesPersistenceAdapter(
  storage: StorageLike | null = getBrowserLocalStorage(),
): DatabaseDetailPreferencesPersistenceAdapter {
  return {
    read: () => readDatabaseDetailPreferences(storage),
    write: (preferences) =>
      safeStorageWrite(
        storage,
        STORAGE_KEY,
        JSON.stringify(normalizeDatabaseDetailPreferences(preferences)),
      ),
  }
}

function createDefaultScheduler(): DatabaseDetailPreferencesScheduler {
  return {
    schedule(callback, delayMs) {
      const timeout = globalThis.setTimeout(callback, delayMs)
      return () => {
        globalThis.clearTimeout(timeout)
      }
    },
  }
}

export function createDatabaseDetailPreferencesRepository({
  adapter = createDatabaseDetailPreferencesPersistenceAdapter(),
  persistenceDelayMs = DEFAULT_PERSISTENCE_DELAY_MS,
  scheduler = createDefaultScheduler(),
}: {
  adapter?: DatabaseDetailPreferencesPersistenceAdapter
  persistenceDelayMs?: number
  scheduler?: DatabaseDetailPreferencesScheduler
} = {}): DatabaseDetailPreferencesRepository {
  let preferences = adapter.read()
  let isDirty = false
  let cancelScheduledFlush: (() => void) | null = null

  const persist = () => {
    if (!isDirty) {
      return true
    }

    const didWrite = adapter.write(preferences)
    if (didWrite) {
      isDirty = false
    }
    return didWrite
  }

  const flush = () => {
    if (cancelScheduledFlush) {
      const cancel = cancelScheduledFlush
      cancelScheduledFlush = null
      cancel()
    }
    return persist()
  }

  const schedulePersistenceWindowEnd = () => {
    if (cancelScheduledFlush) {
      return
    }

    cancelScheduledFlush = scheduler.schedule(() => {
      cancelScheduledFlush = null
      persist()
    }, persistenceDelayMs)
  }

  return {
    flush,
    getPreferences: () => preferences,
    hydrate: () => {
      if (cancelScheduledFlush) {
        const cancel = cancelScheduledFlush
        cancelScheduledFlush = null
        cancel()
      }
      isDirty = false
      preferences = adapter.read()
      return preferences
    },
    update: (next) => {
      const updatedPreferences = mergeDatabaseDetailPreferences(preferences, next)
      if (arePreferenceValuesEqual(preferences, updatedPreferences)) {
        return preferences
      }

      preferences = updatedPreferences
      isDirty = true
      if (!cancelScheduledFlush) {
        persist()
        schedulePersistenceWindowEnd()
      }
      return preferences
    },
  }
}

export function resolveDatabaseDetailDefaultSelection(
  record: AwakenerFullRecord,
  preferences:
    | DatabaseDetailPreferencesPatch
    | DatabaseDetailPreferences = DEFAULT_DATABASE_DETAIL_PREFERENCES,
): AwakenerDatabaseSelection {
  const normalizedPreferences = normalizeDatabaseDetailPreferences(preferences)
  return normalizeAwakenerDatabaseSelectionForRecord(
    record,
    normalizedPreferences.awakener.defaultSelection,
  )
}

export function resolveDatabaseDetailDefaultAwakenerTab(
  preferences?: DatabaseDetailPreferencesPatch | DatabaseDetailPreferences,
  storage?: StorageLike | null,
): DatabaseAwakenerVisibleTab {
  const normalizedPreferences =
    preferences === undefined
      ? readDatabaseDetailPreferences(storage)
      : normalizeDatabaseDetailPreferences(preferences)
  return normalizedPreferences.awakener.defaultTab ?? DEFAULT_DATABASE_AWAKENER_TAB
}
