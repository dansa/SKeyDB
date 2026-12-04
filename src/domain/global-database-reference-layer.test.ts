import {describe, expect, it, vi} from 'vitest'

import {loadPublicRecord} from '@/data-access/public-data/recordRepository'

import {
  resolveDatabaseReferenceInfo,
  resolveDatabaseReferenceInfoById,
  resolveDatabaseReferenceInfoByKindAndName,
  resolveDatabaseOverlay,
} from './database-reference-info'
import {
  buildDatabaseDerivedSkillReferenceInfo,
  buildDatabaseOverlayReferenceInfo,
  type DatabaseReferenceInfo,
} from './database-reference-layer'
import {parseDatabaseRichDescription} from './database-rich-text'
import {
  buildDescriptionArgHover,
  resolveDescriptionArg,
  resolveDescriptionTemplate,
} from './description-args'
import {
  buildCovenantDatabaseDescriptionRecord,
  buildGlobalDatabaseReferenceLayer,
  buildPosseDatabaseDescriptionRecord,
  buildPosseReferenceEntries,
  hydrateGlobalDatabaseReferenceInfo,
} from './global-database-reference-layer'
import {resolveScaledBaseFormula} from './public-description-args'
import * as publicDetailRecordAdapters from './public-detail-record-adapters'
import type {RichSegment} from './rich-text'
import {buildWheelDatabaseDescriptionRecord} from './wheels-database-reference-layer'

function getSegmentText(segment: RichSegment): string {
  switch (segment.type) {
    case 'text':
      return segment.value
    case 'descriptionArg':
      return `[${segment.argKey}]`
    case 'argPlural':
      return `{plural:${segment.argKey}}`
    case 'formatting':
      return segment.segments.map(getSegmentText).join('')
    case 'scaling':
      return segment.values.join('~')
    default:
      return 'name' in segment ? segment.name : ''
  }
}

describe('Primordia STR steal preview', () => {
  it.each(['posse-0002', 'posse-0037'])(
    'keeps %s game copy and exposes two formula hovers',
    async (id) => {
      const posse = await publicDetailRecordAdapters.loadPublicPosseDetailById(id)
      if (!posse) throw new Error('Missing Posse')
      const original = posse.descriptionTemplate
      const formulaContext = {
        accountLevel: 61,
        possePreview: {primordiaChaos: true, pureRealm: false, realmMastery: 500},
      }
      const record = buildPosseDatabaseDescriptionRecord(posse, formulaContext)
      expect(buildPosseDatabaseDescriptionRecord(posse).descriptionTemplate).toBe(original)
      expect(record.descriptionTemplate).toContain('{Steal} [Arg1] {STR}')
      expect(record.descriptionTemplate).toContain(
        'inflict [Exhaustion:Arg2] temporary {STR▼} on each enemy',
      )
      expect(record.descriptionTemplate).toContain(
        'gain [Power:Arg3] temporary {STR} with one living enemy',
      )
      expect(posse.descriptionTemplate).toBe(original)
      expect(record.descriptionArgs.Arg1).toBe(posse.descriptionArgs.Arg1)
      expect(Object.keys(record.descriptionArgs)).toEqual(expect.arrayContaining(['Arg2', 'Arg3']))
      const {Arg2, Arg3} = record.descriptionArgs
      const multiplier = id === 'posse-0002' ? 0.01 : 0.04
      const base =
        (resolveScaledBaseFormula('esotericResearchDepth', formulaContext).value ?? 0) * multiplier
      expect(resolveDescriptionArg(Arg2, {formulaContext}).totalValue).toBe(Math.ceil(base * 1.25))
      expect(resolveDescriptionArg(Arg3, {formulaContext}).totalValue).toBe(Math.ceil(base * 1.5))
      expect(buildDescriptionArgHover(Arg2, {formulaContext})).toContain('Utility Primordia')
      expect(buildDescriptionArgHover(Arg2, {formulaContext})).toContain(
        'Applied separately to each enemy.',
      )
      expect(buildDescriptionArgHover(Arg3, {formulaContext})).toContain('Offensive Primordia')
      expect(buildDescriptionArgHover(Arg3, {formulaContext})).toContain('then round up once')
    },
  )
})

describe('hydrateGlobalDatabaseReferenceInfo', () => {
  it('hydrates all eight Imagery effects from the Void Hues link', async () => {
    const posse = await publicDetailRecordAdapters.loadPublicPosseDetailById('posse-0042')
    const layer = buildGlobalDatabaseReferenceLayer()
    expect(posse?.descriptionTemplate).toContain('{overlay:Constructed Imagery}')
    const imagery = resolveDatabaseReferenceInfoByKindAndName(
      layer,
      'overlay',
      'Constructed Imagery',
    )
    if (!imagery) throw new Error('Missing Constructed Imagery')

    const {description} = await hydrateGlobalDatabaseReferenceInfo(imagery)
    expect(description).toContain('{Exhaust}')
    expect(
      description
        .split('\n')
        .slice(1)
        .map((line) => line.split(':')[0]),
    ).toEqual(['Sun', 'Stars', 'Spring', 'Verse', 'Butterfly', 'Cloud', 'Bouquet', 'Cat'])
  })

  it('links Spiral’s Seal action to the Sealed status without renaming the action', async () => {
    const spiral = await loadPublicRecord('derived-skills', 'derived.global.spiral')
    const description = spiral?.descriptionTemplate
    if (typeof description !== 'string') throw new Error('Missing Spiral description')
    const referenceLayer = buildGlobalDatabaseReferenceLayer()
    expect(parseDatabaseRichDescription({text: description, referenceLayer})).toContainEqual({
      type: 'mechanic',
      name: 'Seal',
    })
    expect(resolveDatabaseOverlay(referenceLayer, 'Seal')?.id).toBe('overlay.global.sealed')
  })

  it("resolves the Unfallen Throne reference to its owner's Stars Surge group", async () => {
    const posse = await publicDetailRecordAdapters.loadPublicPosseDetailById('posse-0065')
    if (!posse?.ownerAwakenerId) throw new Error('Missing The Unfallen Throne owner')

    const ownerFormSkills = await publicDetailRecordAdapters.loadPublicAwakenerFormSkillsById(
      posse.ownerAwakenerId,
    )
    const layer = buildGlobalDatabaseReferenceLayer({ownerFormSkills})
    const record = buildPosseDatabaseDescriptionRecord(posse)
    const segments = parseDatabaseRichDescription({
      text: resolveDescriptionTemplate(record.descriptionTemplate, record.descriptionArgs),
      record,
      referenceLayer: layer,
    })
    expect(segments).toContainEqual(expect.objectContaining({type: 'skill', name: 'Stars Surge'}))

    const surge = resolveDatabaseReferenceInfo(layer, 'Stars Surge')
    if (!surge) throw new Error('Missing Stars Surge')
    expect(surge.description).toContain('fill all three {Orbits}')
    expect(surge.record).toMatchObject({
      nodeKind: 'group',
      childDerivedSkillIds: [
        'theophany-surge-pursuit',
        'theophany-surge-extra-hits',
        'theophany-surge-per-hit',
        'theophany-surge-matching-types',
      ],
    })
    expect(
      resolveDatabaseReferenceInfoById(layer, 'theophany-surge-extra-hits')?.description,
    ).toContain('3-15 hits')
  })

  it.each([
    ['derived.daffodil.thousand-mirage-effect-vulnerable', 'Vulnerable', 'orison'],
    ['derived.daffodil.thousand-mirage-effect-weakness', 'Weakness', 'orison'],
    ['derived.doll-inferno.illusions-end', "Illusion's End", 'overlay'],
    ['derived.xu.betroth', 'Betroth', 'overlay'],
    ['derived.xu.enthrall', 'Enthrall', 'overlay'],
  ])(
    'retains explicit card lookup for %s without changing untyped lookup',
    (id, name, defaultKind) => {
      const layer = buildGlobalDatabaseReferenceLayer()
      expect(resolveDatabaseReferenceInfoById(layer, id)).toMatchObject({id, kind: 'derived-skill'})
      expect(resolveDatabaseReferenceInfoByKindAndName(layer, 'derived-skill', name)?.id).toBe(id)
      expect(resolveDatabaseReferenceInfo(layer, name)?.kind).toBe(defaultKind)
    },
  )

  it('keeps Cocoon of Revival Devour separate from the Caro mechanic', async () => {
    const layer = buildGlobalDatabaseReferenceLayer()
    const cocoon = resolveDatabaseReferenceInfoById(layer, 'derived.global.cocoon-of-revival')
    expect(cocoon).not.toBeNull()
    if (!cocoon) throw new Error('Missing Cocoon of Revival')
    const hydrated = await hydrateGlobalDatabaseReferenceInfo(cocoon)
    const segments = parseDatabaseRichDescription({
      text: hydrated.description,
      record: hydrated.record,
      referenceLayer: layer,
    })
    expect(segments).toContainEqual(
      expect.objectContaining({
        type: 'skill',
        name: 'Devour',
        referenceKind: 'derived-skill',
      }),
    )
    const devour = resolveDatabaseReferenceInfoByKindAndName(layer, 'derived-skill', 'Devour')
    expect(devour).toMatchObject({id: 'derived.global.devour-card', kind: 'derived-skill'})
    if (!devour) throw new Error('Missing Devour choice card')
    expect((await hydrateGlobalDatabaseReferenceInfo(devour)).description).toContain(
      'Restore 30% Max HP',
    )
    expect(resolveDatabaseReferenceInfo(layer, 'Devour')?.kind).toBe('overlay')
    expect(resolveDatabaseReferenceInfoById(layer, 'derived.global.devour-card')).toBe(devour)
    expect(parseDatabaseRichDescription({text: '{Devour}', referenceLayer: layer})).toEqual([
      {type: 'mechanic', name: 'Devour'},
    ])
  })

  it('does not link Vivian potion-type prose to the event Potion card', async () => {
    const layer = buildGlobalDatabaseReferenceLayer()
    const potions = await loadPublicRecord('overlays', 'overlay.vivian.potions')
    expect(potions).not.toBeNull()
    const templates = [
      potions?.descriptionTemplate,
      ...((potions?.upgrades ?? []) as {patch: {descriptionTemplate?: string}}[]).map(
        (upgrade) => upgrade.patch.descriptionTemplate,
      ),
    ]
    for (const text of templates) {
      expect(text).toContain('type of Potion concocted')
      const segments = parseDatabaseRichDescription({text: String(text), referenceLayer: layer})
      expect(segments).not.toContainEqual(expect.objectContaining({type: 'skill', name: 'Potion'}))
    }
    const badge = await loadPublicRecord('relics', 'relic-0328')
    expect(
      parseDatabaseRichDescription({
        text: String(badge?.descriptionTemplate),
        referenceLayer: layer,
      }),
    ).toContainEqual({
      type: 'skill',
      name: 'Potion',
      referenceKind: 'derived-skill',
      referenceId: 'derived.global.event-potion',
    })
  })

  it('keeps the event and Vivian combat Cauldrons distinct through exact relic references', async () => {
    const layer = buildGlobalDatabaseReferenceLayer()
    const image = await loadPublicRecord('relics', 'relic-0327')
    const badge = await loadPublicRecord('relics', 'relic-0328')
    expect(image).toMatchObject({ownerAwakenerId: 'awakener-0062'})
    for (const [record, targetId] of [
      [image, 'derived.vivian.cauldron'],
      [badge, 'derived.global.event-cauldron'],
    ] as const) {
      expect(record).not.toBeNull()
      const segments = parseDatabaseRichDescription({
        text: String(record?.descriptionTemplate),
        referenceLayer: layer,
      })
      expect(segments).toContainEqual({
        type: 'skill',
        name: 'Cauldron',
        referenceKind: 'derived-skill',
        referenceId: targetId,
      })
      const reference = resolveDatabaseReferenceInfoById(layer, targetId)
      expect(reference).toMatchObject({name: 'Cauldron', kind: 'derived-skill'})
      if (!reference) throw new Error(`Missing Cauldron reference: ${targetId}`)
      const hydrated = await hydrateGlobalDatabaseReferenceInfo(reference)
      expect(hydrated.description).toContain(
        targetId === 'derived.vivian.cauldron' ? 'countdown' : 'When 3 cards',
      )
    }
  })

  it('resolves event relic braces to the stack mechanic and generated card', async () => {
    const layer = buildGlobalDatabaseReferenceLayer()
    const flame = resolveDatabaseReferenceInfoByKindAndName(layer, 'overlay', 'Blackened Flame')
    const combustion = resolveDatabaseReferenceInfo(layer, 'Endless Combustion')
    const segments = parseDatabaseRichDescription({
      record: {
        id: 'relic-0324',
        kind: 'relic',
        displayName: 'Blackened Flame',
        descriptionTemplate:
          'Gain {Blackened Flame}, then put {Endless Combustion} into hand. Play a {Burned} card.',
        descriptionArgs: {},
      },
      referenceLayer: layer,
    })
    expect(segments).toContainEqual({type: 'mechanic', name: 'Blackened Flame'})
    expect(segments).toContainEqual({type: 'mechanic', name: 'Burned'})
    expect(segments).toContainEqual({type: 'skill', name: 'Endless Combustion'})
    expect(flame).toMatchObject({kind: 'overlay', id: 'overlay.global.blackened-flame'})
    expect(combustion).toMatchObject({
      kind: 'derived-skill',
      id: 'derived.global.endless-combustion',
    })
    if (!flame || !combustion) throw new Error('Missing event relic references')
    const hydratedFlame = await hydrateGlobalDatabaseReferenceInfo(flame)
    const hydratedCard = await hydrateGlobalDatabaseReferenceInfo(combustion)
    expect(hydratedFlame.description).toContain('10%')
    expect(hydratedCard.description).toContain('3 Arithmetica')
    expect(hydratedCard.description).toContain('take effect twice')
  })

  it('hydrates catalog-backed Orison and Relic family stubs', async () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer()
    const orison = resolveDatabaseReferenceInfoByKindAndName(referenceLayer, 'orison', 'Finesse')
    const relic = resolveDatabaseReferenceInfoByKindAndName(
      referenceLayer,
      'relic',
      'Malignant Child',
    )

    expect(orison).not.toBeNull()
    expect(relic).not.toBeNull()
    if (!orison || !relic) {
      throw new Error('Expected catalog-backed Orison and Relic references.')
    }

    const [hydratedOrison, hydratedRelic] = await Promise.all([
      hydrateGlobalDatabaseReferenceInfo(orison),
      hydrateGlobalDatabaseReferenceInfo(relic),
    ])

    expect(hydratedOrison.description).not.toBe('')
    expect(hydratedRelic.description).not.toBe('')
  })

  it('hydrates the exact Orison and Relic variants selected by compact references', async () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer()
    const orison = resolveDatabaseReferenceInfoByKindAndName(
      referenceLayer,
      'orison',
      'Computation',
    )
    const relic = resolveDatabaseReferenceInfoByKindAndName(
      referenceLayer,
      'relic',
      'Malignant Child',
    )
    if (!orison || !relic) {
      throw new Error('Expected exact-variant family references.')
    }

    const [hydratedOrison, hydratedRelic] = await Promise.all([
      hydrateGlobalDatabaseReferenceInfo({...orison, variantId: 'orison-variant-0004'}),
      hydrateGlobalDatabaseReferenceInfo({...relic, variantId: 'relic-variant-0341'}),
    ])

    expect(hydratedOrison).toMatchObject({
      id: 'orison-0002',
      variantId: 'orison-variant-0004',
      description: 'When played, gain 2 Arithmetica.',
    })
    expect(hydratedRelic).toMatchObject({
      id: 'relic-0207',
      variantId: 'relic-variant-0341',
    })
    expect(hydratedRelic.description).toContain('inflict 2 stacks of')
    expect(hydratedRelic.description).toContain('+30%')
  })

  it('hydrates Pickman overlay descriptions with the E2 exact-variant replacements', async () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer()
    const orisons = resolveDatabaseReferenceInfoByKindAndName(
      referenceLayer,
      'overlay',
      'Painted Orisons',
    )
    const relics = resolveDatabaseReferenceInfoByKindAndName(
      referenceLayer,
      'overlay',
      'Painted Relics',
    )
    if (!orisons || !relics) {
      throw new Error('Expected Pickman overlay references.')
    }

    expect(resolveDatabaseReferenceInfo(referenceLayer, 'Painted Golden Relics')?.id).toBe(
      relics.id,
    )

    const [baseOrisons, e2Orisons, baseRelics, e2Relics] = await Promise.all([
      hydrateGlobalDatabaseReferenceInfo(orisons),
      hydrateGlobalDatabaseReferenceInfo(orisons, undefined, null, 'E2'),
      hydrateGlobalDatabaseReferenceInfo(relics),
      hydrateGlobalDatabaseReferenceInfo(relics, undefined, null, 'E2'),
    ])

    expect(baseOrisons.description).toContain('{orison:0002@v-0003|Computation}')
    expect(e2Orisons.description).toContain('{orison:0002@v-0004|Computation}')
    expect(baseRelics.description).toContain('{relic:0207@v-0340|Malignant Child}')
    expect(e2Relics.description).toContain('{relic:0207@v-0341|Malignant Child}')
  })

  it('hydrates wheel descriptions through per-record detail loading', async () => {
    const loadPublicWheelDetailById = vi.spyOn(
      publicDetailRecordAdapters,
      'loadPublicWheelDetailById',
    )
    const info = await hydrateGlobalDatabaseReferenceInfo({
      kind: 'wheel',
      id: 'wheel-0001',
      name: 'Dark Star',
      label: 'Wheel · SSR · Caro',
      record: buildWheelDatabaseDescriptionRecord({
        id: 'wheel-0001',
        name: 'Dark Star',
        descriptionTemplate: '',
        descriptionArgs: {},
      }),
      description: '',
      keywordFooterText: undefined,
      descriptionRank: undefined,
      descriptionMaxRank: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    })

    expect(loadPublicWheelDetailById).toHaveBeenCalledWith('wheel-0001')
    expect(info.description).not.toBe('')
    expect(info.kind).toBe('wheel')
  })

  it('hydrates catalog-backed overlay descriptions through per-record detail loading', async () => {
    const loadPublicOverlayDetailById = vi.spyOn(
      publicDetailRecordAdapters,
      'loadPublicOverlayDetailById',
    )
    const info = await hydrateGlobalDatabaseReferenceInfo(
      buildDatabaseOverlayReferenceInfo({
        id: 'overlay.global.counter',
        displayName: 'Counter',
        overlayType: 'mechanic',
        aliases: [],
        iconId: 'IconS_Buff_019',
        descriptionTemplate: '',
        descriptionArgs: {},
      }),
    )

    expect(loadPublicOverlayDetailById).toHaveBeenCalledWith('overlay.global.counter')
    expect(info.description).toContain('When taking Active DMG')
    expect(
      resolveDescriptionTemplate(info.record.descriptionTemplate, info.record.descriptionArgs),
    ).toContain('{Pure DMG}')
    expect(info.kind).toBe('overlay')
  })

  it('hydrates catalog-backed derived skill descriptions through per-record detail loading', async () => {
    const loadPublicDerivedSkillDetailById = vi.spyOn(
      publicDetailRecordAdapters,
      'loadPublicDerivedSkillDetailById',
    )
    const info: DatabaseReferenceInfo = {
      kind: 'derived-skill',
      id: 'derived.arachne.guiding-strings',
      name: 'Guiding Strings',
      label: 'Derived · Guiding Strings',
      record: {
        id: 'derived.arachne.guiding-strings',
        displayName: 'Guiding Strings',
        aliases: [],
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        childDerivedSkillIds: [],
        variants: [],
      },
      description: '',
      keywordFooterText: undefined,
      descriptionRank: 1,
      descriptionMaxRank: 6,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    }

    const hydrated = await hydrateGlobalDatabaseReferenceInfo(info)

    expect(loadPublicDerivedSkillDetailById).toHaveBeenCalledWith('derived.arachne.guiding-strings')
    expect(hydrated.description).toContain('Lose 2% of Max HP')
    expect(hydrated.kind).toBe('derived-skill')
  })

  it('preserves wheel refinement when hydrating a derived skill from a catalog stub', async () => {
    const info: DatabaseReferenceInfo = {
      kind: 'derived-skill',
      id: 'derived.global.falling-upward',
      name: 'Falling Upward',
      label: 'Card · Derived · Cost —',
      record: {
        id: 'derived.global.falling-upward',
        displayName: 'Falling Upward',
        aliases: [],
        descriptionTemplate: '',
        descriptionArgs: {},
        cardKeywords: [],
        childDerivedSkillIds: [],
        variants: [],
      },
      description: '',
      keywordFooterText: undefined,
      descriptionRank: 1,
      descriptionMaxRank: 6,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    }

    const hydrated = await hydrateGlobalDatabaseReferenceInfo(info, {
      wheelRefinementLevel: 3,
    })

    expect(hydrated.description).toMatch(/100 fixed Aliemus/i)
    expect(hydrated.descriptionRank).toBe(4)
  })

  it('hydrates posse descriptions through per-record detail loading', async () => {
    const loadPublicPosseDetailById = vi.spyOn(
      publicDetailRecordAdapters,
      'loadPublicPosseDetailById',
    )
    const info = await hydrateGlobalDatabaseReferenceInfo({
      kind: 'posse',
      id: 'posse-0001',
      name: 'Flora',
      label: 'Posse · Aequor',
      record: buildPosseDatabaseDescriptionRecord({
        id: 'posse-0001',
        name: 'Flora',
        descriptionTemplate: '',
        descriptionArgs: {},
      }),
      description: '',
      keywordFooterText: undefined,
      descriptionRank: undefined,
      descriptionMaxRank: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    })

    expect(loadPublicPosseDetailById).toHaveBeenCalledWith('posse-0001')
    expect(info.description).not.toBe('')
    expect(info.kind).toBe('posse')
  })

  it('hydrates every covenant set effect into reference descriptions', async () => {
    const info = await hydrateGlobalDatabaseReferenceInfo({
      kind: 'covenant',
      id: 'covenant-0001',
      name: 'Deus Ex Machina',
      label: 'Covenant',
      record: buildCovenantDatabaseDescriptionRecord({
        id: 'covenant-0001',
        name: 'Deus Ex Machina',
        descriptionTemplate: '',
        descriptionArgs: {},
      }),
      description: '',
      keywordFooterText: undefined,
      descriptionRank: undefined,
      descriptionMaxRank: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    })

    expect(info.description).toContain('3 Set')
    expect(info.description).toContain('Realm Mastery +12')
    expect(info.description).toContain('6 Set')
    expect(info.description).toContain('Gain 1 Arithmetica')
  })

  it('keeps hydrated covenant set effects when parsed for rich-text rendering', async () => {
    const info = await hydrateGlobalDatabaseReferenceInfo({
      kind: 'covenant',
      id: 'covenant-0001',
      name: 'Deus Ex Machina',
      label: 'Covenant',
      record: buildCovenantDatabaseDescriptionRecord({
        id: 'covenant-0001',
        name: 'Deus Ex Machina',
        descriptionTemplate: '',
        descriptionArgs: {},
      }),
      description: '',
      keywordFooterText: undefined,
      descriptionRank: undefined,
      descriptionMaxRank: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    })
    const renderedText = parseDatabaseRichDescription({
      text: info.description,
      record: info.record,
    })
      .map(getSegmentText)
      .join('')

    expect(renderedText).toContain('3 Set')
    expect(renderedText).toContain('6 Set')
    expect(renderedText).toContain('Gain 1 Arithmetica')
  })
})

describe('buildPosseReferenceEntries', () => {
  it('resolves catalog descriptions for related-reference previews', () => {
    const [info] = buildPosseReferenceEntries(
      [
        {
          id: 'posse-memory-test',
          index: 999,
          name: 'Primordial Memory·Catalyst',
          realm: 'OTHER',
          isFadedLegacy: false,
          lineupToken: 'I',
          descriptionTemplate: 'All Awakeners gain [Arg1] Aliemus.',
          descriptionArgs: {Arg1: {kind: 'fixed', value: '5'}},
        },
      ],
      {primordiaAllChaosTeam: true},
    )

    expect(info.description).toBe('All Awakeners gain 5 Aliemus.')
  })
})

describe('buildDatabaseDerivedSkillReferenceInfo', () => {
  const record = {
    id: 'derived.global.falling-upward',
    displayName: 'Falling Upward',
    aliases: [],
    descriptionTemplate: 'Gain Aliemus.',
    descriptionArgs: {},
    cardFamily: 'command',
    cardTypes: ['derived'],
    countsAs: [],
    cardKeywords: [],
    childDerivedSkillIds: [],
    variants: [],
  }

  it.each([
    ['0', 'Cost 0 · Command · Derived'],
    ['3', 'Cost 3 · Command · Derived'],
  ])('includes cost %s without repeating the card name', (cost, expectedLabel) => {
    expect(buildDatabaseDerivedSkillReferenceInfo({...record, cost}).label).toBe(expectedLabel)
  })

  it('labels synthetic groups without presenting a fake cost', () => {
    expect(buildDatabaseDerivedSkillReferenceInfo({...record, nodeKind: 'group'}).label).toBe(
      'Group · Command · Derived',
    )
  })
})

describe('buildGlobalDatabaseReferenceLayer', () => {
  it('uses canonical card metadata in skill popovers', () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer({
      awakenerSkills: [
        {
          id: 'skill.test.mortal-blast',
          ownerAwakenerId: 999,
          kind: 'command',
          displayName: 'Mortal Blast',
          cost: '1',
          cardFamily: 'command',
          cardTypes: ['skill'],
          countsAs: ['strike'],
          descriptionTemplate: 'Deal damage.',
          descriptionArgs: {},
          cardKeywords: [],
          variants: [],
        },
      ],
      covenants: [],
      derivedSkills: [],
      overlays: [],
      posses: [],
      wheels: [],
    })

    expect(referenceLayer.referenceInfoById.get('skill.test.mortal-blast')?.label).toBe(
      'Cost 1 · Command · Skill · Counts as Strike',
    )
  })

  it('keeps same-named overlays ahead of skills and derived records', () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer({
      awakenerSkills: [
        {
          id: 'skill.test.counter',
          ownerAwakenerId: 999,
          kind: 'strike',
          displayName: 'Counter',
          descriptionTemplate: 'Counter skill.',
          descriptionArgs: {},
          cardKeywords: [],
          variants: [],
        },
      ],
      covenants: [],
      derivedSkills: [
        {
          id: 'derived.test.counter',
          displayName: 'Counter',
          aliases: [],
          descriptionTemplate: 'Counter derived.',
          descriptionArgs: {},
          cardKeywords: [],
          childDerivedSkillIds: [],
          variants: [],
        },
      ],
      overlays: [
        {
          id: 'overlay.test.counter',
          displayName: 'Counter',
          overlayType: 'mechanic',
          aliases: [],
          descriptionTemplate: 'Counter overlay.',
          descriptionArgs: {},
        },
      ],
      posses: [],
      wheels: [],
    })

    expect(resolveDatabaseReferenceInfo(referenceLayer, 'Counter')).toEqual(
      expect.objectContaining({
        kind: 'overlay',
        id: 'overlay.test.counter',
      }),
    )
    expect(referenceLayer.referenceInfoById.get('skill.test.counter')?.kind).toBe('skill')
    expect(referenceLayer.referenceInfoById.get('derived.test.counter')?.kind).toBe('derived-skill')
    expect(
      resolveDatabaseReferenceInfoByKindAndName(referenceLayer, 'derived-skill', 'Counter')?.id,
    ).toBe('derived.test.counter')
    expect(referenceLayer.cardNames.has('Counter')).toBe(false)
  })

  it('indexes derived skill aliases for global artifact descriptions', () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer({
      awakenerSkills: [],
      covenants: [],
      derivedSkills: [
        {
          id: 'derived.pontos.gaunts',
          ownerAwakenerId: 58,
          displayName: 'Gaunts',
          aliases: ['Gaunt'],
          descriptionTemplate: 'Count as 2 {Gaunt} cards.',
          descriptionArgs: {},
          cardKeywords: [],
          childDerivedSkillIds: [],
          variants: [],
        },
      ],
      overlays: [],
      posses: [],
      wheels: [],
    })

    expect(referenceLayer.cardNames.has('Gaunt')).toBe(true)
    expect(resolveDatabaseReferenceInfo(referenceLayer, 'Gaunt')).toEqual(
      expect.objectContaining({
        kind: 'derived-skill',
        id: 'derived.pontos.gaunts',
      }),
    )
    expect(
      parseDatabaseRichDescription({
        text: 'When playing a {Gaunt} card, consume 1 stack.',
        referenceLayer,
      }),
    ).toContainEqual({type: 'skill', name: 'Gaunt'})
  })

  it('resolves typed global Insight references to the utility card over same-name owner cards', () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer({
      awakenerSkills: [],
      covenants: [],
      derivedSkills: [
        {
          id: 'derived.daffodil.thousand-mirage-effect-insight',
          ownerAwakenerId: 12,
          displayName: 'Insight',
          aliases: [],
          descriptionTemplate: 'Daffodil-specific Insight.',
          descriptionArgs: {},
          cardKeywords: [],
          childDerivedSkillIds: [],
          variants: [],
        },
        {
          id: 'derived.global.insight',
          displayName: 'Insight',
          aliases: [],
          descriptionTemplate: 'Draw 1 card.',
          descriptionArgs: {},
          cardKeywords: [],
          childDerivedSkillIds: [],
          variants: [],
        },
      ],
      overlays: [],
      posses: [
        {
          id: 'posse-0028',
          index: 28,
          name: 'Symphony Fourth',
          realm: 'CHAOS',
          isFadedLegacy: false,
          lineupToken: 'I',
        },
      ],
      wheels: [],
    })

    expect(
      resolveDatabaseReferenceInfoByKindAndName(referenceLayer, 'derived-skill', 'Insight'),
    ).toEqual(
      expect.objectContaining({
        kind: 'derived-skill',
        id: 'derived.global.insight',
      }),
    )
    expect(
      parseDatabaseRichDescription({
        text: 'Create 4 {derived:Insight}.',
        referenceLayer,
      }),
    ).toContainEqual({type: 'skill', name: 'Insight', referenceKind: 'derived-skill'})
  })

  it('indexes Relic families for typed rich-text references', () => {
    const referenceLayer = buildGlobalDatabaseReferenceLayer({
      awakenerSkills: [],
      covenants: [],
      derivedSkills: [],
      orisons: [],
      overlays: [],
      posses: [],
      relics: [
        {
          id: 'relic-0207',
          kind: 'GENERIC',
          relicType: 'Relic',
          categories: ['ASTRAL_REIGN'],
          rarity: 'N',
          aliases: ['Painted Malignant Child'],
          variantCount: 5,
          variantCategoryTiers: [{category: 'ASTRAL_REIGN', tier: 'Silver'}],
          variantTiers: ['Silver', 'Gold'],
          defaultVariantCategory: 'ASTRAL_REIGN',
          defaultVariantId: 'relic-variant-0338',
          route: {slug: 'malignant-child', canonicalPath: '/database/relics/malignant-child'},
          assetId: 'Icon_Creation_066',
          name: 'Malignant Child',
          description: 'Inflict Weakness.',
        },
      ],
      wheels: [],
    })

    expect(
      resolveDatabaseReferenceInfoByKindAndName(referenceLayer, 'relic', 'Malignant Child'),
    ).toEqual(
      expect.objectContaining({
        kind: 'relic',
        id: 'relic-0207',
      }),
    )
    expect(
      parseDatabaseRichDescription({
        text: 'Choose {relic:Malignant Child}.',
        referenceLayer,
      }),
    ).toContainEqual({type: 'skill', name: 'Malignant Child', referenceKind: 'relic'})
  })
})
