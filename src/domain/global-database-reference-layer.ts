import {getAwakenerOverlays} from './awakener-overlays'
import {getAwakenerSkills} from './awakener-skills'
import type {
  AwakenerEnlightenRecord,
  AwakenerOverlayRecord,
  AwakenerSkillRecord,
  AwakenerTalentRecord,
  DerivedSkillRecord,
  FullStats,
} from './awakener-source-schema'
import {applyOverlayEnlightenUpgradesThroughSlot} from './awakeners-full-resolver'
import {formatCanonicalCardMetadata} from './card-classification'
import {buildCardKeywordFooterText} from './card-keywords'
import {getCovenants, type Covenant} from './covenants'
import type {CovenantFullRecord} from './covenants-full'
import {
  addDatabaseReferenceInfoById,
  buildDatabaseDerivedSkillReferenceInfo,
  buildDatabaseOverlayLookup,
  buildDatabaseOverlayReferenceInfo,
  buildDatabasePosseReferenceInfo,
  DatabaseReferenceLookupAccumulator,
  getDatabaseDerivedSkillAliases,
  type DatabaseReferenceInfo,
  type ResolvedDatabaseReferenceLayer,
} from './database-reference-layer'
import {getDerivedSkills} from './derived-skills'
import type {PrimordiaPossePreviewArg} from './description-args'
import {
  resolveDescribedRecord,
  type CovenantDatabaseDescriptionRecord,
  type PosseDatabaseDescriptionRecord,
  type RelicDatabaseDescriptionRecord,
  type OrisonDatabaseDescriptionRecord,
  type WheelDatabaseDescriptionRecord,
} from './description-records'
import {getDefaultOrisonVariant, getOrisons, getOrisonVariantById, type Orison} from './orisons'
import {getPosses, type Posse} from './posses'
import type {PosseFullRecord} from './posses-full'
import type {PublicFormulaContext} from './public-formula-context'
import {getRealmLabel} from './realms'
import {
  getDefaultRelicVariant,
  getRelics,
  getRelicVariantById,
  normalizeRelicDescriptionTemplate,
  type Relic,
} from './relics'
import {getWheels, type Wheel} from './wheels'
import {buildWheelDatabaseDescriptionRecord} from './wheels-database-reference-layer'

type ArtifactDescriptionRecord =
  | WheelDatabaseDescriptionRecord
  | PosseDatabaseDescriptionRecord
  | CovenantDatabaseDescriptionRecord
  | RelicDatabaseDescriptionRecord
  | OrisonDatabaseDescriptionRecord

const SPLIT_STR_STEAL_POSSES = new Set(['posse-0002', 'posse-0037'])
const STR_STEAL_TEXT = /\{Steal\} \[Arg1\] \{STR\} from (?:them|all enemies|each enemy)(?=\.)/

export function buildPosseDatabaseDescriptionRecord(
  record: Pick<
    PosseFullRecord,
    'id' | 'name' | 'ownerAwakenerId' | 'descriptionTemplate' | 'descriptionArgs'
  >,
  formulaContext?: PublicFormulaContext,
): PosseDatabaseDescriptionRecord {
  const description: PosseDatabaseDescriptionRecord = {
    id: record.id,
    kind: 'posse',
    displayName: record.name,
    ownerAwakenerId: record.ownerAwakenerId,
    descriptionTemplate: record.descriptionTemplate,
    descriptionArgs: record.descriptionArgs,
  }
  const args = record.descriptionArgs
  const base = Object.hasOwn(args, 'Arg1') ? args.Arg1 : undefined
  if (
    !formulaContext?.possePreview?.primordiaChaos ||
    !SPLIT_STR_STEAL_POSSES.has(record.id) ||
    !STR_STEAL_TEXT.test(record.descriptionTemplate) ||
    Object.hasOwn(args, 'Arg2') ||
    Object.hasOwn(args, 'Arg3') ||
    base?.kind !== 'computed' ||
    base.formulaKey !== 'scaled' ||
    base.baseFormula !== 'esotericResearchDepth'
  ) {
    return description
  }

  const previewArg = (
    scalingBucket: PrimordiaPossePreviewArg['scalingBucket'],
    formulaNote: string,
  ): PrimordiaPossePreviewArg => ({
    kind: 'computed',
    formulaKey: 'primordiaPosseScaled',
    baseFormula: base.baseFormula,
    multiplier: base.multiplier,
    inputs: [...base.inputs, 'realmMasteryFinal', 'primordiaAllChaosTeam'],
    baseRounding: 'none',
    scalingBucket,
    rounding: 'ceil',
    formulaNote,
  })

  return {
    ...description,
    descriptionTemplate: record.descriptionTemplate.replace(
      STR_STEAL_TEXT,
      '$& (inflict [Exhaustion:Arg2] temporary {STR▼} on each enemy; gain [Power:Arg3] temporary {STR} with one living enemy)',
    ),
    descriptionArgs: {
      ...args,
      Arg2: previewArg('utility', 'Applied separately to each enemy.'),
      Arg3: previewArg(
        'offensive',
        'Shown for one living enemy. For more, multiply the unrounded amount by the living enemy count, then round up once.',
      ),
    },
  }
}

export function buildCovenantDatabaseDescriptionRecord(record: {
  id: string
  name: string
  descriptionTemplate: string
  descriptionArgs: CovenantDatabaseDescriptionRecord['descriptionArgs']
}): CovenantDatabaseDescriptionRecord {
  return {
    id: record.id,
    kind: 'covenant',
    displayName: record.name,
    descriptionTemplate: record.descriptionTemplate,
    descriptionArgs: record.descriptionArgs,
  }
}

function buildArtifactReferenceInfo(
  record: ArtifactDescriptionRecord,
  label: string,
  formulaContext?: PublicFormulaContext,
): DatabaseReferenceInfo<ArtifactDescriptionRecord> {
  const resolved = resolveDescribedRecord(record, {formulaContext}, {formulaContext})

  return {
    kind: record.kind,
    id: record.id,
    name: record.displayName,
    label,
    record,
    description: resolved.description,
    keywordFooterText: undefined,
    descriptionRank: undefined,
    descriptionMaxRank: undefined,
    influencingEnlightenSlots: [],
    influencingTalentIds: [],
    influenceBadges: [],
  }
}

function buildArtifactReferenceStub(
  record: ArtifactDescriptionRecord,
  label: string,
): DatabaseReferenceInfo<ArtifactDescriptionRecord> {
  return {
    kind: record.kind,
    id: record.id,
    name: record.displayName,
    label,
    record,
    description: '',
    keywordFooterText: undefined,
    descriptionRank: undefined,
    descriptionMaxRank: undefined,
    influencingEnlightenSlots: [],
    influencingTalentIds: [],
    influenceBadges: [],
  }
}

function buildCovenantSetEffectReferenceInfo(
  record: CovenantFullRecord,
  label: string,
  formulaContext?: PublicFormulaContext,
): DatabaseReferenceInfo<ArtifactDescriptionRecord> | null {
  const setInfos = record.setEffects.map((setEffect) => ({
    label: `${setEffect.set.toString()} Set`,
    info: buildArtifactReferenceInfo(
      buildCovenantDatabaseDescriptionRecord({
        id: `${record.id}:${setEffect.set.toString()}`,
        name: record.name,
        descriptionTemplate: setEffect.descriptionTemplate,
        descriptionArgs: setEffect.descriptionArgs,
      }),
      `Covenant · ${setEffect.set.toString()} Set`,
      formulaContext,
    ),
  }))

  if (setInfos.length === 0) {
    return null
  }

  const description = setInfos
    .map(({info, label: setLabel}) => `${setLabel}: ${info.description}`)
    .join('\n\n')

  return {
    ...setInfos[0].info,
    id: record.id,
    name: record.name,
    label,
    record: buildCovenantDatabaseDescriptionRecord({
      id: record.id,
      name: record.name,
      descriptionTemplate: description,
      descriptionArgs: {},
    }),
    description,
  }
}

function buildAwakenerSkillReferenceInfo(
  record: AwakenerSkillRecord,
  formulaContext?: PublicFormulaContext,
): DatabaseReferenceInfo<AwakenerSkillRecord> {
  const resolved = resolveDescribedRecord(
    record,
    {rank: 1, formulaContext},
    {maxRank: 6, formulaContext},
  )

  return {
    kind: 'skill',
    id: record.id,
    name: record.displayName,
    label: formatCanonicalCardMetadata(record, record.cost ?? '—'),
    record,
    description: resolved.description,
    keywordFooterText: buildCardKeywordFooterText(record.cardKeywords),
    descriptionRank: 1,
    descriptionMaxRank: 6,
    influencingEnlightenSlots: [],
    influencingTalentIds: [],
    influenceBadges: [],
  }
}

function buildAwakenerTalentReferenceInfo(
  record: AwakenerTalentRecord,
  formulaContext?: PublicFormulaContext,
): DatabaseReferenceInfo<AwakenerTalentRecord> {
  const resolved = resolveDescribedRecord(
    record,
    {rank: record.maxLevel ?? 1, formulaContext},
    {maxRank: record.maxLevel, formulaContext},
  )

  return {
    kind: 'talent',
    id: record.id,
    name: record.displayName,
    label: `Talent · ${record.displayName}`,
    record,
    description: resolved.description,
    keywordFooterText: undefined,
    descriptionRank: record.maxLevel ?? 1,
    descriptionMaxRank: record.maxLevel,
    influencingEnlightenSlots: [],
    influencingTalentIds: [],
    influenceBadges: [],
  }
}

function buildAwakenerEnlightenReferenceInfo(
  record: AwakenerEnlightenRecord,
  formulaContext?: PublicFormulaContext,
): DatabaseReferenceInfo<AwakenerEnlightenRecord> {
  const resolved = resolveDescribedRecord(record, {formulaContext}, {formulaContext})

  return {
    kind: 'enlighten',
    id: record.id,
    name: record.displayName,
    label: `Enlighten · ${record.slot}`,
    record,
    description: resolved.description,
    keywordFooterText: undefined,
    descriptionRank: undefined,
    descriptionMaxRank: undefined,
    influencingEnlightenSlots: [],
    influencingTalentIds: [],
    influenceBadges: [],
  }
}

function buildOverlayNameSet(overlays: AwakenerOverlayRecord[]): Set<string> {
  const names = new Set<string>()
  for (const overlay of overlays) {
    names.add(overlay.displayName.toLowerCase())
    for (const alias of overlay.aliases) {
      names.add(alias.toLowerCase())
    }
  }
  return names
}

export function buildPosseReferenceEntries(
  records: Posse[],
  formulaContext?: PublicFormulaContext,
): DatabaseReferenceInfo<ArtifactDescriptionRecord>[] {
  return records.map((record) => buildDatabasePosseReferenceInfo(record, formulaContext))
}

function buildCovenantReferenceEntries(
  records: Covenant[],
): DatabaseReferenceInfo<ArtifactDescriptionRecord>[] {
  return records.map((record) =>
    buildArtifactReferenceStub(
      {
        id: record.id,
        kind: 'covenant',
        displayName: record.name,
        descriptionTemplate: '',
        descriptionArgs: {},
      },
      'Covenant',
    ),
  )
}

function buildWheelReferenceEntries(
  records: Wheel[],
): DatabaseReferenceInfo<ArtifactDescriptionRecord>[] {
  return records.map((record) =>
    buildArtifactReferenceStub(
      buildWheelDatabaseDescriptionRecord({
        id: record.id,
        name: record.name,
        ownerAwakenerId: record.ownerAwakenerId,
        descriptionTemplate: '',
        descriptionArgs: {},
      }),
      `Wheel · ${record.rarity} · ${getRealmLabel(record.realm)}`,
    ),
  )
}

export function buildOrisonReferenceEntries(
  records: Orison[] = getOrisons(),
): DatabaseReferenceInfo<ArtifactDescriptionRecord>[] {
  return records.map((record) =>
    buildArtifactReferenceStub(
      {
        id: record.id,
        kind: 'orison',
        displayName: record.name,
        descriptionTemplate: '',
        descriptionArgs: {},
      },
      `Orison · ${record.orisonType === 'STANDARD' ? 'Standard' : 'Special'}`,
    ),
  )
}

export function buildRelicReferenceEntries(
  records: Relic[] = getRelics(),
): DatabaseReferenceInfo<ArtifactDescriptionRecord>[] {
  return records.map((record) =>
    buildArtifactReferenceStub(
      {
        id: record.id,
        kind: 'relic',
        displayName: record.name,
        descriptionTemplate: '',
        descriptionArgs: {},
      },
      'Relic',
    ),
  )
}

export interface BuildGlobalDatabaseReferenceLayerOptions {
  formulaContext?: PublicFormulaContext
  overlays?: AwakenerOverlayRecord[]
  derivedSkills?: DerivedSkillRecord[]
  ownerFormSkills?: DerivedSkillRecord[]
  awakenerSkills?: AwakenerSkillRecord[]
  posses?: Posse[]
  covenants?: Covenant[]
  wheels?: Wheel[]
  orisons?: Orison[]
  relics?: Relic[]
  extraReferences?: {record: ArtifactDescriptionRecord; label: string}[]
}

export function buildGlobalDatabaseReferenceLayer({
  awakenerSkills = getAwakenerSkills(),
  covenants = getCovenants(),
  derivedSkills = getDerivedSkills(),
  ownerFormSkills = [],
  extraReferences = [],
  formulaContext,
  overlays = getAwakenerOverlays(),
  orisons = getOrisons(),
  posses = getPosses(),
  relics = getRelics(),
  wheels = getWheels(),
}: BuildGlobalDatabaseReferenceLayerOptions = {}): ResolvedDatabaseReferenceLayer {
  const referenceInfos = new DatabaseReferenceLookupAccumulator()
  const overlayNameSet = buildOverlayNameSet(overlays)
  const allDerivedSkills = [...ownerFormSkills, ...derivedSkills]
  const referencedDerivedSkills = allDerivedSkills.filter(
    (entry) => !overlayNameSet.has(entry.displayName.toLowerCase()),
  )
  const referencedAwakenerSkills = awakenerSkills.filter(
    (entry) => !overlayNameSet.has(entry.displayName.toLowerCase()),
  )
  const extraReferenceInfos = extraReferences.map((entry) =>
    buildArtifactReferenceInfo(entry.record, entry.label, formulaContext),
  )
  const wheelInfos = buildWheelReferenceEntries(wheels)
  const posseInfos = buildPosseReferenceEntries(posses, formulaContext)
  const covenantInfos = buildCovenantReferenceEntries(covenants)
  const orisonInfos = buildOrisonReferenceEntries(orisons)
  const relicInfos = buildRelicReferenceEntries(relics)

  referenceInfos.addMany([
    ...extraReferenceInfos,
    ...wheelInfos,
    ...posseInfos,
    ...covenantInfos,
    ...orisonInfos,
    ...relicInfos,
  ])

  // Same-name mechanics win untyped lookup, but typed references still need the
  // card in the ID index. Filtering it out entirely defeats explicit references.
  for (const record of allDerivedSkills) {
    const info = buildDatabaseDerivedSkillReferenceInfo(record, formulaContext)
    if (overlayNameSet.has(record.displayName.toLowerCase())) {
      addDatabaseReferenceInfoById(referenceInfos.referenceInfoById, info)
    } else {
      referenceInfos.add(info, getDatabaseDerivedSkillAliases(record))
    }
  }

  for (const record of awakenerSkills) {
    const info = buildAwakenerSkillReferenceInfo(record, formulaContext)
    if (overlayNameSet.has(record.displayName.toLowerCase())) {
      addDatabaseReferenceInfoById(referenceInfos.referenceInfoById, info)
    } else {
      referenceInfos.add(info)
    }
  }

  for (const overlay of overlays) {
    referenceInfos.add(
      buildDatabaseOverlayReferenceInfo(overlay, null, [], formulaContext),
      overlay.aliases,
    )
  }

  return {
    cardNames: new Set([
      ...extraReferenceInfos.map((info) => info.name),
      ...wheelInfos.map((info) => info.name),
      ...posseInfos.map((info) => info.name),
      ...covenantInfos.map((info) => info.name),
      ...orisonInfos.map((info) => info.name),
      ...relicInfos.map((info) => info.name),
      ...referencedDerivedSkills.map((entry) => entry.displayName),
      ...referencedDerivedSkills.flatMap((entry) => getDatabaseDerivedSkillAliases(entry)),
      ...referencedAwakenerSkills.map((entry) => entry.displayName),
    ]),
    accessibleOverlays: overlays,
    referenceInfoByName: referenceInfos.referenceInfoByName,
    referenceInfoById: referenceInfos.referenceInfoById,
    overlayByName: buildDatabaseOverlayLookup(overlays),
  }
}

export async function hydrateGlobalDatabaseReferenceInfo(
  info: DatabaseReferenceInfo,
  formulaContext?: PublicFormulaContext,
  stats: FullStats | null = null,
  selectedEnlightenSlot: AwakenerEnlightenRecord['slot'] | null = null,
): Promise<DatabaseReferenceInfo> {
  if (info.description) {
    return info
  }

  if (info.kind === 'skill') {
    const {loadPublicSkillDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicSkillDetailById(info.id)
    return record ? buildAwakenerSkillReferenceInfo(record, formulaContext) : info
  }

  if (info.kind === 'talent') {
    const {loadPublicTalentDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicTalentDetailById(info.id)
    return record ? buildAwakenerTalentReferenceInfo(record, formulaContext) : info
  }

  if (info.kind === 'enlighten') {
    const {loadPublicEnlightenDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicEnlightenDetailById(info.id)
    return record ? buildAwakenerEnlightenReferenceInfo(record, formulaContext) : info
  }

  if (info.kind === 'derived-skill') {
    const {loadPublicDerivedSkillDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicDerivedSkillDetailById(info.id)
    const rank = info.descriptionRank === 1 ? undefined : info.descriptionRank
    return record ? buildDatabaseDerivedSkillReferenceInfo(record, formulaContext, {rank}) : info
  }

  if (info.kind === 'overlay') {
    const {loadPublicOverlayDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicOverlayDetailById(info.id)
    return record
      ? buildDatabaseOverlayReferenceInfo(
          applyOverlayEnlightenUpgradesThroughSlot(record, selectedEnlightenSlot),
          stats,
          info.influenceBadges ?? [],
          formulaContext,
          info.descriptionRank,
        )
      : info
  }

  if (info.kind === 'wheel') {
    const {loadPublicWheelDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicWheelDetailById(info.id)
    if (!record) {
      return info
    }
    return buildArtifactReferenceInfo(
      buildWheelDatabaseDescriptionRecord(record),
      info.label,
      formulaContext,
    )
  }

  if (info.kind === 'posse') {
    const {loadPublicPosseDetailById} = await import('./public-detail-record-adapters')
    const record = await loadPublicPosseDetailById(info.id)
    if (!record) {
      return info
    }
    return buildArtifactReferenceInfo(
      buildPosseDatabaseDescriptionRecord(record, formulaContext),
      info.label,
      formulaContext,
    )
  }

  if (info.kind === 'relic') {
    const {loadRelicRecordById} = await import('./relics')
    const record = await loadRelicRecordById(info.id)
    if (!record) return info
    const variant =
      (info.variantId ? getRelicVariantById(record, info.variantId) : undefined) ??
      getDefaultRelicVariant(record)
    const variantHasEffect = Boolean(variant.descriptionTemplate.trim())
    return {
      ...buildArtifactReferenceInfo(
        {
          id: record.id,
          kind: 'relic',
          displayName: record.name,
          descriptionTemplate: normalizeRelicDescriptionTemplate(
            variantHasEffect ? variant.descriptionTemplate : record.descriptionTemplate,
          ),
          descriptionArgs: variantHasEffect ? variant.descriptionArgs : record.descriptionArgs,
        },
        info.label,
        formulaContext,
      ),
      variantId: variant.id,
    }
  }

  if (info.kind === 'orison') {
    const {loadOrisonRecordById} = await import('./orisons')
    const record = await loadOrisonRecordById(info.id)
    if (!record) return info
    const variant =
      (info.variantId ? getOrisonVariantById(record, info.variantId) : undefined) ??
      getDefaultOrisonVariant(record)
    return {
      ...buildArtifactReferenceInfo(
        {
          id: record.id,
          kind: 'orison',
          displayName: record.name,
          descriptionTemplate: variant.descriptionTemplate || record.descriptionTemplate,
          descriptionArgs: Object.keys(variant.descriptionArgs).length
            ? variant.descriptionArgs
            : record.descriptionArgs,
        },
        info.label,
        formulaContext,
      ),
      variantId: variant.id,
    }
  }

  const {loadPublicCovenantDetailById} = await import('./public-detail-record-adapters')
  const record = await loadPublicCovenantDetailById(info.id)
  if (!record) {
    return info
  }

  return buildCovenantSetEffectReferenceInfo(record, info.label, formulaContext) ?? info
}
