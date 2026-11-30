import {describe, expect, it, vi} from 'vitest'

import type {AwakenerFullRecord} from './awakeners-full'
import {
  DEFAULT_DATABASE_DETAIL_PREFERENCES,
  createDatabaseDetailPreferencesPersistenceAdapter,
  createDatabaseDetailPreferencesRepository,
  normalizeDatabaseDetailPreferences,
  readDatabaseDetailPreferences,
  resolveDatabaseDetailDefaultAwakenerTab,
  resolveDatabaseDetailDefaultSelection,
  type DatabaseDetailPreferences,
  writeDatabaseDetailPreferences,
} from './database-detail-preferences'
import {DEFAULT_POSSE_PREVIEW} from './posse-preview'

function createStorage(initial: Record<string, string> = {}) {
  const state = new Map(Object.entries(initial))
  return {
    getItem(key: string) {
      return state.get(key) ?? null
    },
    setItem(key: string, value: string) {
      state.set(key, value)
    },
    removeItem(key: string) {
      state.delete(key)
    },
  }
}

describe('database-detail-preferences', () => {
  it('normalizes persisted preferences and falls back on invalid values', () => {
    expect(
      normalizeDatabaseDetailPreferences({
        shared: {
          showTagIcons: false,
          clickOutsideClosesPopovers: false,
          fontScale: 'large',
          accountLevel: 999,
        },
        awakener: {
          showVisibleScaling: false,
          defaultTab: 'builds',
          defaultSelection: {
            awakenerLevel: 999,
            psycheSurgeOffset: -5,
            skillLevel: 9,
            selectedEnlightenSlot: 'AbsoluteAxiom',
            soulforgeLevel: -2,
          },
        },
        wheel: {
          defaultEnhanceLevel: 999,
          expandLoreByDefault: true,
        },
      }),
    ).toEqual({
      shared: {
        showTagIcons: false,
        clickOutsideClosesPopovers: false,
        fontScale: 'large',
        accountLevel: 100,
      },
      awakener: {
        showVisibleScaling: false,
        defaultTab: 'builds',
        defaultSelection: {
          awakenerLevel: 90,
          psycheSurgeOffset: 0,
          skillLevel: 6,
          selectedEnlightenSlot: 'AbsoluteAxiom',
          soulforgeLevel: 0,
          gnosticPotentialLevel: 0,
        },
      },
      wheel: {
        defaultEnhanceLevel: 15,
        expandLoreByDefault: true,
      },
      posse: DEFAULT_POSSE_PREVIEW,
    })
  })

  it('reads stored preferences safely and ignores invalid payloads', () => {
    const validStorage = createStorage({
      'database-detail-preferences': JSON.stringify({
        shared: {
          showTagIcons: false,
          clickOutsideClosesPopovers: false,
          fontScale: 'medium',
          accountLevel: 77,
        },
        awakener: {
          showVisibleScaling: false,
          defaultTab: 'lore',
          defaultSelection: {
            awakenerLevel: 90,
            psycheSurgeOffset: 2,
            skillLevel: 4,
            selectedEnlightenSlot: 'E2',
            soulforgeLevel: 3,
          },
        },
        wheel: {
          defaultEnhanceLevel: 7,
          expandLoreByDefault: true,
        },
      }),
    })

    expect(readDatabaseDetailPreferences(validStorage)).toEqual({
      shared: {
        showTagIcons: false,
        clickOutsideClosesPopovers: false,
        fontScale: 'medium',
        accountLevel: 77,
      },
      awakener: {
        showVisibleScaling: false,
        defaultTab: 'lore',
        defaultSelection: {
          awakenerLevel: 90,
          psycheSurgeOffset: 2,
          skillLevel: 4,
          selectedEnlightenSlot: 'E2',
          soulforgeLevel: 3,
          gnosticPotentialLevel: 0,
        },
      },
      wheel: {
        defaultEnhanceLevel: 7,
        expandLoreByDefault: true,
      },
      posse: DEFAULT_POSSE_PREVIEW,
    })

    const invalidStorage = createStorage({
      'database-detail-preferences': '{not json',
    })

    expect(readDatabaseDetailPreferences(invalidStorage)).toEqual(
      DEFAULT_DATABASE_DETAIL_PREFERENCES,
    )
  })

  it('falls back safely when browser storage access is denied', () => {
    const deniedStorage = {
      getItem() {
        throw new Error('denied')
      },
      setItem() {
        throw new Error('denied')
      },
      removeItem() {
        throw new Error('denied')
      },
    }
    const adapter = createDatabaseDetailPreferencesPersistenceAdapter(deniedStorage)

    expect(adapter.read()).toEqual(DEFAULT_DATABASE_DETAIL_PREFERENCES)
    expect(adapter.write(DEFAULT_DATABASE_DETAIL_PREFERENCES)).toBe(false)
  })

  it('falls back to Upgrades for a saved Sprite default while preserving other preferences', () => {
    const storage = createStorage({
      'database-detail-preferences': JSON.stringify({
        awakener: {defaultTab: 'sprite', showVisibleScaling: false},
      }),
    })

    expect(readDatabaseDetailPreferences(storage).awakener).toMatchObject({
      defaultTab: null,
      showVisibleScaling: false,
    })
    expect(resolveDatabaseDetailDefaultAwakenerTab(undefined, storage)).toBe('upgrades')
  })

  it('writes normalized preferences for later sessions', () => {
    const storage = createStorage()

    expect(
      writeDatabaseDetailPreferences(
        {
          shared: {
            clickOutsideClosesPopovers: false,
            fontScale: 'medium',
            accountLevel: 42,
          },
          awakener: {
            showVisibleScaling: false,
            defaultTab: 'skills',
            defaultSelection: {
              awakenerLevel: 70,
              psycheSurgeOffset: 1,
              skillLevel: 3,
              selectedEnlightenSlot: 'E1',
              soulforgeLevel: 2,
              gnosticPotentialLevel: 1,
            },
          },
          wheel: {
            defaultEnhanceLevel: 11,
            expandLoreByDefault: true,
          },
        },
        storage,
      ),
    ).toBe(true)

    expect(JSON.parse(storage.getItem('database-detail-preferences') ?? 'null')).toEqual({
      shared: {
        showTagIcons: true,
        clickOutsideClosesPopovers: false,
        fontScale: 'medium',
        accountLevel: 42,
      },
      awakener: {
        showVisibleScaling: false,
        defaultTab: 'skills',
        defaultSelection: {
          awakenerLevel: 70,
          psycheSurgeOffset: 1,
          skillLevel: 3,
          selectedEnlightenSlot: 'E1',
          soulforgeLevel: 2,
          gnosticPotentialLevel: 1,
        },
      },
      wheel: {
        defaultEnhanceLevel: 11,
        expandLoreByDefault: true,
      },
      posse: DEFAULT_POSSE_PREVIEW,
    })
  })

  it('coalesces updates and persists the latest normalized snapshot', () => {
    const writes: DatabaseDetailPreferences[] = []
    const scheduledCallbacks: (() => void)[] = []
    const cancel = vi.fn()
    const repository = createDatabaseDetailPreferencesRepository({
      adapter: {
        read: () => DEFAULT_DATABASE_DETAIL_PREFERENCES,
        write: (preferences) => {
          writes.push(preferences)
          return true
        },
      },
      scheduler: {
        schedule(callback) {
          scheduledCallbacks.push(callback)
          return cancel
        },
      },
    })

    expect(repository.update({shared: {accountLevel: 51}}).shared.accountLevel).toBe(51)
    expect(repository.update({shared: {accountLevel: 52}}).shared.accountLevel).toBe(52)
    expect(repository.update({shared: {accountLevel: 999}}).shared.accountLevel).toBe(100)
    expect(writes).toHaveLength(1)
    expect(writes[0]?.shared.accountLevel).toBe(51)

    scheduledCallbacks[0]?.()

    expect(writes).toHaveLength(2)
    expect(writes[1]?.shared.accountLevel).toBe(100)
    expect(cancel).not.toHaveBeenCalled()
  })

  it('flushes pending updates deterministically and cancels the scheduled write', () => {
    const storage = createStorage()
    const cancel = vi.fn()
    const repository = createDatabaseDetailPreferencesRepository({
      adapter: createDatabaseDetailPreferencesPersistenceAdapter(storage),
      scheduler: {
        schedule() {
          return cancel
        },
      },
    })

    repository.update({wheel: {defaultEnhanceLevel: 9}})

    expect(JSON.parse(storage.getItem('database-detail-preferences') ?? 'null')).toMatchObject({
      wheel: {defaultEnhanceLevel: 9},
    })
    repository.update({wheel: {defaultEnhanceLevel: 10}})
    expect(repository.flush()).toBe(true)
    expect(cancel).toHaveBeenCalledOnce()
    expect(JSON.parse(storage.getItem('database-detail-preferences') ?? 'null')).toMatchObject({
      wheel: {defaultEnhanceLevel: 10},
    })
    expect(repository.flush()).toBe(true)
  })

  it('keeps failed writes dirty so a later flush can retry the latest value', () => {
    const write = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)
    const repository = createDatabaseDetailPreferencesRepository({
      adapter: {
        read: () => DEFAULT_DATABASE_DETAIL_PREFERENCES,
        write,
      },
      scheduler: {
        schedule() {
          return vi.fn()
        },
      },
    })

    repository.update({shared: {fontScale: 'large'}})

    expect(repository.flush()).toBe(false)
    expect(repository.flush()).toBe(true)
    expect(write).toHaveBeenCalledTimes(3)
    expect(write.mock.calls[2]?.[0].shared.fontScale).toBe('large')
  })

  it('upgrades legacy flat preferences into the modal-scoped shape', () => {
    const legacyStorage = createStorage({
      'database-detail-preferences': JSON.stringify({
        showVisibleScaling: false,
        defaultAwakenerDetailTab: 'builds',
        showTagIcons: false,
        clickOutsideClosesPopovers: false,
        fontScale: 'medium',
        accountLevel: 22,
        defaultSelection: {
          awakenerLevel: 90,
          psycheSurgeOffset: 2,
          skillLevel: 4,
          selectedEnlightenSlot: 'E2',
          soulforgeLevel: 3,
        },
        defaultWheelEnhanceLevel: 5,
        expandWheelLoreByDefault: true,
      }),
    })

    expect(readDatabaseDetailPreferences(legacyStorage)).toEqual({
      shared: {
        showTagIcons: false,
        clickOutsideClosesPopovers: false,
        fontScale: 'medium',
        accountLevel: 22,
      },
      awakener: {
        showVisibleScaling: false,
        defaultTab: 'builds',
        defaultSelection: {
          awakenerLevel: 90,
          psycheSurgeOffset: 2,
          skillLevel: 4,
          selectedEnlightenSlot: 'E2',
          soulforgeLevel: 3,
          gnosticPotentialLevel: 0,
        },
      },
      wheel: {
        defaultEnhanceLevel: 5,
        expandLoreByDefault: true,
      },
      posse: DEFAULT_POSSE_PREVIEW,
    })
  })

  it('preserves Posse preview settings independently of shared settings', () => {
    const storage = createStorage()
    expect(readDatabaseDetailPreferences(storage).posse).toEqual({
      primordiaChaos: false,
      pureRealm: false,
      realmMastery: 0,
    })
    writeDatabaseDetailPreferences(
      {posse: {primordiaChaos: true, pureRealm: true, realmMastery: 425.9}},
      storage,
    )
    writeDatabaseDetailPreferences({shared: {accountLevel: 57}}, storage)
    expect(readDatabaseDetailPreferences(storage)).toMatchObject({
      posse: {primordiaChaos: true, pureRealm: true, realmMastery: 425},
      shared: {accountLevel: 57},
    })
    writeDatabaseDetailPreferences({posse: {realmMastery: -5}}, storage)
    expect(readDatabaseDetailPreferences(storage).posse.realmMastery).toBe(0)
  })

  it('resolves persisted defaults against an awakener contract', () => {
    const record = buildRecord()

    expect(
      resolveDatabaseDetailDefaultSelection(record, {
        ...DEFAULT_DATABASE_DETAIL_PREFERENCES,
        awakener: {
          ...DEFAULT_DATABASE_DETAIL_PREFERENCES.awakener,
          defaultSelection: {
            awakenerLevel: 90,
            psycheSurgeOffset: 4,
            skillLevel: 5,
            selectedEnlightenSlot: 'AbsoluteAxiom',
            soulforgeLevel: 8,
            gnosticPotentialLevel: 2,
          },
        },
      }),
    ).toEqual({
      awakenerLevel: 90,
      psycheSurgeOffset: 4,
      skillLevel: 5,
      selectedEnlightenSlot: 'E3',
      soulforgeLevel: 3,
      gnosticPotentialLevel: 0,
    })
  })

  it('falls back to upgrades for unset or invalid default tab preferences', () => {
    expect(resolveDatabaseDetailDefaultAwakenerTab()).toBe('upgrades')
    expect(
      resolveDatabaseDetailDefaultAwakenerTab(
        undefined,
        createStorage({
          'database-detail-preferences': JSON.stringify({
            awakener: {
              defaultTab: 'builds',
            },
          }),
        }),
      ),
    ).toBe('builds')
    expect(
      resolveDatabaseDetailDefaultAwakenerTab({
        awakener: {
          defaultTab: 'lore',
        },
      }),
    ).toBe('lore')
    expect(
      readDatabaseDetailPreferences(
        createStorage({
          'database-detail-preferences': JSON.stringify({
            awakener: {
              defaultTab: 'teams',
            },
          }),
        }),
      ).awakener.defaultTab,
    ).toBeNull()
  })
})

function buildRecord(): AwakenerFullRecord {
  return {
    id: 1,
    key: 'test',
    displayName: 'Test',
    aliases: ['test'],
    faction: 'Test',
    realm: 'CHAOS',
    rarity: 'SSR',
    type: 'ASSAULT',
    stats: {
      CON: '100',
      ATK: '100',
      DEF: '100',
      CritRate: '5%',
      CritDamage: '50%',
      AliemusRegen: '0',
      KeyflareRegen: '15',
      RealmMastery: '0',
      SigilYield: '0%',
      DamageAmplification: '0%',
      DeathResistance: '0%',
    },
    primaryScalingBase: 20,
    statScaling: {CON: 1, ATK: 1, DEF: 1},
    substatScaling: {},
    assets: {portraitKey: 'test', iconKey: 'test'},
    searchTags: [],
    cards: {
      C1: {
        id: 'skill.test.c1',
        ownerAwakenerId: 1,
        kind: 'rouse',
        displayName: 'Rouse',
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        variants: [],
      },
      C2: {
        id: 'skill.test.c2',
        ownerAwakenerId: 1,
        kind: 'strike',
        displayName: 'Strike',
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        variants: [],
      },
      C3: {
        id: 'skill.test.c3',
        ownerAwakenerId: 1,
        kind: 'defense',
        displayName: 'Defense',
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        variants: [],
      },
      C4: {
        id: 'skill.test.c4',
        ownerAwakenerId: 1,
        kind: 'command',
        displayName: 'C4',
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        variants: [],
        cost: '1',
      },
      C5: {
        id: 'skill.test.c5',
        ownerAwakenerId: 1,
        kind: 'command',
        displayName: 'C5',
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        variants: [],
        cost: '1',
      },
      Exalt: {
        id: 'skill.test.exalt',
        ownerAwakenerId: 1,
        kind: 'exalt',
        displayName: 'Exalt',
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        variants: [],
      },
      promotedExtras: [],
    },
    talents: {
      T1: undefined,
      T2: undefined,
      T3: {
        id: 'talent.test.soulforge-aptitude',
        ownerAwakenerId: 1,
        displayName: 'Soulforge Aptitude',
        descriptionTemplate: '',
        descriptionArgs: {},
        hasLevelScaledDescription: true,
        maxLevel: 3,
      },
      T4: undefined,
      extraTalents: [],
    },
    enlightens: {
      E1: {
        id: 'enlighten.test.e1',
        ownerAwakenerId: 1,
        slot: 'E1',
        displayName: 'E1',
        descriptionTemplate: '',
        descriptionArgs: {},
      },
      E2: {
        id: 'enlighten.test.e2',
        ownerAwakenerId: 1,
        slot: 'E2',
        displayName: 'E2',
        descriptionTemplate: '',
        descriptionArgs: {},
      },
      E3: {
        id: 'enlighten.test.e3',
        ownerAwakenerId: 1,
        slot: 'E3',
        displayName: 'E3',
        descriptionTemplate: '',
        descriptionArgs: {},
      },
      AbsoluteAxiom: undefined,
    },
    derivedSkills: [],
  }
}
