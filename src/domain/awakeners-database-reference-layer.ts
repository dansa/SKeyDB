import {buildAwakenerFormGroupRecord} from './awakener-forms'
import {getAwakenerOverlays} from './awakener-overlays'
import {type AwakenerOverlayRecord, type DerivedSkillRecord} from './awakener-source-schema'
import type {
  DatabaseDescribedEntry,
  ResolvedAwakenerDatabaseReferenceLayer,
  ResolvedAwakenerDatabaseShellView,
} from './awakeners-database-view'
import {type AwakenerFullRecord} from './awakeners-full'
import {
  buildAccessibleDatabaseOverlays,
  buildDatabaseDerivedSkillReferenceInfo,
  buildDatabaseOverlayLookup,
  buildDatabaseOverlayReferenceInfo,
  DatabaseReferenceLookupAccumulator,
  getDatabaseDerivedSkillAliases,
  type DatabaseReferenceInfo,
} from './database-reference-layer'
import {getDerivedSkills} from './derived-skills'
import {
  resolveDescribedRecord,
  type DescribedRecord,
  type OrisonDatabaseDescriptionRecord,
} from './description-records'
import {
  buildOrisonReferenceEntries,
  buildPosseReferenceEntries,
  buildRelicReferenceEntries,
} from './global-database-reference-layer'
import {getPosses} from './posses'
import {getTemporaryOrisonApplicationMembers} from './temporary-orison-applications'
import {buildWheelReferenceInfoEntries} from './wheels-database-reference-layer'

type DatabaseReferenceKind = DatabaseReferenceInfo['kind']

export function collectAwakenerDatabaseCardNames(
  record: Pick<AwakenerFullRecord, 'cards' | 'talents' | 'enlightens' | 'derivedSkills' | 'forms'>,
  derivedSkills: DerivedSkillRecord[] = getDerivedSkills(),
): Set<string> {
  const names = new Set<string>()

  for (const card of [
    record.cards.C1,
    record.cards.C2,
    record.cards.C3,
    record.cards.C4,
    record.cards.C5,
    record.cards.Exalt,
    ...(record.cards.OverExalt ? [record.cards.OverExalt] : []),
  ]) {
    names.add(card.displayName)
  }

  for (const entry of record.cards.promotedExtras) {
    names.add(entry.displayName)
  }

  for (const form of record.forms?.alternatives ?? []) {
    for (const group of form.skillGroups) {
      if (group.reference) {
        names.add(group.reference.name)
        for (const alias of group.reference.aliases ?? []) names.add(alias)
      }
      for (const entry of group.entries) names.add(entry.title)
    }
  }

  for (const entry of [
    record.talents.T1,
    record.talents.T2,
    record.talents.T3,
    record.talents.T4,
    ...record.talents.extraTalents,
  ]) {
    if (entry) {
      names.add(entry.displayName)
    }
  }

  for (const entry of [
    record.enlightens.E1,
    record.enlightens.E2,
    record.enlightens.E3,
    ...(record.enlightens.AbsoluteAxiom ? [record.enlightens.AbsoluteAxiom] : []),
  ]) {
    names.add(entry.displayName)
  }

  for (const entry of record.derivedSkills) {
    names.add(entry.displayName)
    for (const alias of getDatabaseDerivedSkillAliases(entry)) {
      names.add(alias)
    }
  }

  for (const entry of derivedSkills) {
    if (entry.ownerAwakenerId === undefined) {
      names.add(entry.displayName)
      for (const alias of getDatabaseDerivedSkillAliases(entry)) {
        names.add(alias)
      }
    }
  }

  return names
}

function buildReferenceInfoFromEntry<TRecord extends DescribedRecord>(
  kind: DatabaseReferenceKind,
  entry: DatabaseDescribedEntry<TRecord>,
  overrides: Partial<
    Pick<
      DatabaseReferenceInfo<TRecord>,
      'keywordFooterText' | 'influencingEnlightenSlots' | 'influencingTalentIds' | 'influenceBadges'
    >
  > = {},
): DatabaseReferenceInfo<TRecord> {
  return {
    kind,
    id: entry.record.id,
    name: entry.record.displayName,
    label: entry.label,
    record: entry.record,
    description: entry.resolved.description,
    keywordFooterText: entry.keywordFooterText,
    descriptionRank: entry.descriptionRank,
    descriptionMaxRank: entry.descriptionMaxRank,
    influencingEnlightenSlots: entry.influencingEnlightenSlots,
    influencingTalentIds: entry.influencingTalentIds,
    influenceBadges: entry.influenceBadges,
    ...overrides,
  }
}

function addDescribedReferenceInfos<TRecord extends DescribedRecord>(
  accumulator: DatabaseReferenceLookupAccumulator,
  entries: DatabaseDescribedEntry<TRecord>[],
  buildInfo: (entry: DatabaseDescribedEntry<TRecord>) => DatabaseReferenceInfo<TRecord>,
): void {
  for (const entry of entries) {
    accumulator.add(buildInfo(entry))
  }
}

export {buildDatabaseOverlayLabel as buildAwakenerDatabaseOverlayLabel} from './database-reference-layer'

function buildReferenceLookups(
  shellView: ResolvedAwakenerDatabaseShellView,
  accessibleOverlays: AwakenerOverlayRecord[],
  globalDerivedSkills: DerivedSkillRecord[],
  wheelReferenceInfos: DatabaseReferenceInfo[],
): {byId: Map<string, DatabaseReferenceInfo>; byName: Map<string, DatabaseReferenceInfo>} {
  const accumulator = new DatabaseReferenceLookupAccumulator()

  addDescribedReferenceInfos(accumulator, shellView.commandCards, (entry) =>
    buildReferenceInfoFromEntry('skill', entry),
  )
  addDescribedReferenceInfos(accumulator, shellView.exalts, (entry) =>
    buildReferenceInfoFromEntry('skill', entry),
  )
  addDescribedReferenceInfos(accumulator, shellView.talents, (entry) =>
    buildReferenceInfoFromEntry('talent', entry, {
      keywordFooterText: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    }),
  )
  addDescribedReferenceInfos(accumulator, shellView.enlightens, (entry) =>
    buildReferenceInfoFromEntry('enlighten', entry, {
      keywordFooterText: undefined,
      influencingEnlightenSlots: [],
      influencingTalentIds: [],
      influenceBadges: [],
    }),
  )
  for (const entry of shellView.derivedSkills) {
    accumulator.add(
      buildReferenceInfoFromEntry('derived-skill', entry),
      getDatabaseDerivedSkillAliases(entry.record),
    )
  }
  for (const entry of shellView.promotedExtras) {
    accumulator.add(
      buildReferenceInfoFromEntry('derived-skill', entry),
      getDatabaseDerivedSkillAliases(entry.record),
    )
  }

  for (const groups of shellView.formSkillGroups?.values() ?? []) {
    for (const group of groups) {
      addDescribedReferenceInfos(accumulator, group.entries, (entry) => ({
        ...buildReferenceInfoFromEntry('derived-skill', entry),
        label: [
          entry.record.cost === undefined ? undefined : `Cost ${entry.record.cost}`,
          group.reference?.name ?? 'Form ability',
        ]
          .filter(Boolean)
          .join(' · '),
      }))
      const groupRecord = buildAwakenerFormGroupRecord(
        shellView.record.id,
        group.id,
        group,
        group.entries.map(({record}) => record.id),
      )
      if (!groupRecord) continue
      accumulator.add(
        buildDatabaseDerivedSkillReferenceInfo(groupRecord, shellView.formulaContext, {
          rank: shellView.skillLevel,
          stats: shellView.stats,
        }),
        groupRecord.aliases,
      )
    }
  }

  for (const record of globalDerivedSkills) {
    accumulator.add(
      buildDatabaseDerivedSkillReferenceInfo(record, shellView.formulaContext, {
        rank: shellView.skillLevel,
        stats: shellView.stats,
      }),
      getDatabaseDerivedSkillAliases(record),
    )
  }

  for (const overlay of accessibleOverlays) {
    accumulator.add(
      buildDatabaseOverlayReferenceInfo(
        overlay,
        shellView.stats,
        shellView.overlayInfluenceBadgesById[overlay.id] ?? [],
        shellView.formulaContext,
        shellView.selection.soulforgeLevel,
      ),
      overlay.aliases,
    )
  }

  for (const wheelInfo of wheelReferenceInfos) {
    accumulator.add(wheelInfo)
  }
  for (const entry of [...shellView.commandCards, ...shellView.exalts]) {
    for (const {orison, temporaryEffect} of getTemporaryOrisonApplicationMembers(entry.record)) {
      const record: OrisonDatabaseDescriptionRecord = {
        id: orison.id,
        kind: 'orison',
        displayName: orison.name,
        ...temporaryEffect,
      }
      const resolved = resolveDescribedRecord(
        record,
        {
          rank: shellView.skillLevel,
          stats: shellView.stats,
          formulaContext: shellView.formulaContext,
        },
        {
          maxRank: 6,
          stats: shellView.stats,
          formulaContext: shellView.formulaContext,
        },
      )
      accumulator.add({
        kind: 'orison',
        id: orison.id,
        name: orison.name,
        label: 'Temporary Orison effect',
        record,
        description: resolved.description,
        descriptionRank: shellView.skillLevel,
        descriptionMaxRank: 6,
        influencingEnlightenSlots: [],
        influencingTalentIds: [],
        influenceBadges: [],
      })
    }
  }
  accumulator.addMany(buildPosseReferenceEntries(getPosses(), shellView.formulaContext))
  accumulator.addMany(buildOrisonReferenceEntries())
  accumulator.addMany(buildRelicReferenceEntries())

  return accumulator.toLookups()
}

export interface BuildAwakenerDatabaseReferenceLayerOptions {
  shellView: ResolvedAwakenerDatabaseShellView
  overlays?: AwakenerOverlayRecord[]
  derivedSkills?: DerivedSkillRecord[]
}

export function buildAwakenerDatabaseReferenceLayer({
  shellView,
  overlays = getAwakenerOverlays(),
  derivedSkills = getDerivedSkills(),
}: BuildAwakenerDatabaseReferenceLayerOptions): ResolvedAwakenerDatabaseReferenceLayer {
  const globalDerivedSkills = derivedSkills.filter((entry) => entry.ownerAwakenerId === undefined)
  const accessibleOverlays = buildAccessibleDatabaseOverlays(
    shellView.record.id,
    overlays,
    shellView.overlayOverridesById,
  )
  const wheelReferenceInfos = buildWheelReferenceInfoEntries()
  const referenceLookups = buildReferenceLookups(
    shellView,
    accessibleOverlays,
    globalDerivedSkills,
    wheelReferenceInfos,
  )

  return {
    resolutionScope: 'owner',
    cardNames: new Set([
      ...collectAwakenerDatabaseCardNames(shellView.resolvedRecord, globalDerivedSkills),
      ...wheelReferenceInfos.map((info) => info.name),
    ]),
    accessibleOverlays,
    referenceInfoByName: referenceLookups.byName,
    referenceInfoById: referenceLookups.byId,
    overlayByName: buildDatabaseOverlayLookup(accessibleOverlays),
  }
}
