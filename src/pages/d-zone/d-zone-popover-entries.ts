import type {RelicDatabaseDescriptionRecord} from '@/domain/description-records'
import type {DzoneMonsterAlertStats, DzoneResolvedMonster} from '@/domain/dzone'
import {
  getRelicVariantById,
  loadRelicRecordById,
  normalizeRelicDescriptionTemplate,
  type PublicRelicRecord,
  type PublicRelicVariant,
} from '@/domain/relics'
import type {DatabasePopoverEntry} from '@/features/database/popover'

type DatabaseDescriptionSection = NonNullable<DatabasePopoverEntry['descriptionSections']>[number]

type DzoneRelicEffectRecord = Pick<
  PublicRelicRecord | PublicRelicVariant,
  'id' | 'name' | 'descriptionTemplate' | 'descriptionArgs' | 'lore'
>

function buildRelicDescriptionRecord(
  record: DzoneRelicEffectRecord,
): RelicDatabaseDescriptionRecord {
  return {
    id: record.id,
    kind: 'relic',
    displayName: record.name,
    descriptionTemplate: normalizeRelicDescriptionTemplate(record.descriptionTemplate),
    descriptionArgs: record.descriptionArgs,
  }
}

function getMonsterDescriptionText(monster: DzoneResolvedMonster): string | undefined {
  return monster.descriptionTemplate.trim() ? monster.descriptionTemplate : undefined
}

function formatDzoneMonsterHp(hp: number): string {
  if (hp >= 1000000) return `${formatCompactNumber(hp / 1000000)}M`
  if (hp > 100000) return `${formatCompactNumber(hp / 1000)}K`
  if (hp >= 10000) return `${formatCompactNumber(hp / 1000)}K`
  return hp.toString()
}

function formatCompactNumber(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? rounded.toString() : rounded.toFixed(1)
}

function formatPercent(value: number): string {
  const percent = value * 100
  const rounded = Math.round(percent * 10) / 10
  return Number.isInteger(rounded) ? `${rounded.toString()}%` : `${rounded.toFixed(1)}%`
}

function buildDzoneMonsterAlertMetaText(stats: DzoneMonsterAlertStats): string {
  return buildDzoneMonsterAlertMetaSegments(stats)
    .map((segment) => segment.text)
    .join('')
}

function buildDzoneMonsterAlertMetaSegments(stats: DzoneMonsterAlertStats) {
  const hpBarCount = getDzoneMonsterHpBarCount(stats)
  const displayHp = getDzoneMonsterHpTotal(stats)
  const segments = [
    {text: 'Level '},
    {text: stats.level.toString(), tone: 'value' as const},
    {text: ' · HP '},
    {text: formatDzoneMonsterHp(displayHp), tone: 'value' as const},
  ]

  if (displayHp !== stats.hp) {
    const conditional = stats.hpBarPhases?.some((phase) => phase.reviveCondition !== undefined)
    segments.push({text: conditional ? ' total with Soulblight' : ' total'})
  }

  if (hpBarCount) {
    segments.push({text: ' · '}, {text: `${hpBarCount.toString()} bars`})
  }

  return segments
}

function getDzoneMonsterHpBarCount(stats: DzoneMonsterAlertStats): number | undefined {
  if (stats.hpBars && stats.hpBars > 1) return stats.hpBars
  if (stats.hpBarValues && stats.hpBarValues.length > 1) return stats.hpBarValues.length
  return undefined
}

function getDzoneMonsterHpTotal(stats: DzoneMonsterAlertStats): number {
  if (stats.effectiveHp) return stats.effectiveHp
  if (stats.hpBarValues && stats.hpBarValues.length > 1) {
    return stats.hpBarValues.reduce((total, hp) => total + hp, 0)
  }
  const hpBarCount = getDzoneMonsterHpBarCount(stats)
  return hpBarCount ? stats.hp * hpBarCount : stats.hp
}

function buildDzoneMonsterHpAttributeRows(stats: DzoneMonsterAlertStats) {
  const hpBarText = buildDzoneMonsterHpBarText(stats)
  if (!hpBarText) {
    return undefined
  }
  const rows = [
    {
      label: 'HP bars',
      value: hpBarText,
    },
  ]
  const rouseText = buildDzoneMonsterRouseText(stats)
  if (rouseText) {
    rows.push({label: 'Rouse', value: rouseText})
  }
  return rows
}

function buildDzoneMonsterHpBarText(stats: DzoneMonsterAlertStats): string | undefined {
  if (stats.hpBarValues && stats.hpBarValues.length > 1) {
    return stats.hpBarValues.map(formatDzoneMonsterHp).join(' › ')
  }

  const hpBarCount = getDzoneMonsterHpBarCount(stats)
  return hpBarCount ? `${formatDzoneMonsterHp(stats.hp)} × ${hpBarCount.toString()}` : undefined
}

function buildDzoneMonsterRouseText(stats: DzoneMonsterAlertStats): string | undefined {
  const phases = stats.hpBarPhases?.filter((phase) => phase.bar > 1) ?? []
  let previousMultiplier = 1
  const segments: string[] = []

  for (const phase of phases) {
    const details = []
    const maxHpMultiplier =
      phase.maxHpMultiplier !== undefined && phase.maxHpMultiplier !== 1
        ? phase.maxHpMultiplier
        : undefined
    const repeatsPreviousMultiplier =
      maxHpMultiplier !== undefined && maxHpMultiplier === previousMultiplier
    if (
      maxHpMultiplier !== undefined &&
      !repeatsPreviousMultiplier &&
      (phase.kind === 'maxHpMultiplier' || phase.kind === 'maxHpMultiplierPartialRevive')
    ) {
      details.push(`max HP ×${formatCompactNumber(maxHpMultiplier)}`)
    }
    if (
      phase.healPercent !== undefined &&
      phase.healPercent !== 1 &&
      (phase.kind === 'partialRevive' || phase.kind === 'maxHpMultiplierPartialRevive')
    ) {
      details.push(
        `${phase.healPercent < 1 ? 'revives at' : 'heals to'} ${formatPercent(phase.healPercent)}`,
      )
    }
    if (phase.reviveCondition === 'soulblightActive') {
      details.push('only while Soulblight is active')
    }
    if (maxHpMultiplier !== undefined) {
      previousMultiplier = maxHpMultiplier
    }
    if (details.length > 0) {
      segments.push(`Bar ${phase.bar.toString()} ${details.join(', ')}`)
    }
  }

  return segments.length > 0 ? segments.join('; ') : undefined
}

export function buildDzoneMonsterPopoverEntry({
  monster,
  thumbnailSrc,
}: {
  monster: DzoneResolvedMonster
  thumbnailSrc?: string
}): DatabasePopoverEntry {
  const descriptionText = getMonsterDescriptionText(monster)

  return {
    key: `dzone-monster:${monster.id}`,
    name: monster.name,
    label: monster.alertStats ? buildDzoneMonsterAlertMetaText(monster.alertStats) : '',
    labelSegments: monster.alertStats
      ? buildDzoneMonsterAlertMetaSegments(monster.alertStats)
      : undefined,
    description: '',
    attributeRows: monster.alertStats
      ? buildDzoneMonsterHpAttributeRows(monster.alertStats)
      : undefined,
    thumbnail: thumbnailSrc ? {src: thumbnailSrc, alt: monster.name} : undefined,
    descriptionSections: [
      descriptionText
        ? {label: 'Description', description: descriptionText, tone: 'lore' as const}
        : null,
      ...monster.characteristics.map((characteristic) => ({
        label: characteristic.name,
        description: characteristic.descriptionTemplate,
      })),
    ].filter((section): section is DatabaseDescriptionSection => Boolean(section)),
  }
}

export function buildDzoneRelicPopoverEntry({
  record,
  variantId,
  thumbnailSrc,
}: {
  record: PublicRelicRecord
  variantId?: string
  thumbnailSrc?: string
}): DatabasePopoverEntry {
  const variant = variantId ? getRelicVariantById(record, variantId) : undefined
  if (variantId && !variant) {
    throw new Error(`Relic family "${record.id}" does not contain variant "${variantId}".`)
  }
  const effectRecord = variant ?? record
  const descriptionRecord = buildRelicDescriptionRecord(effectRecord)
  const descriptionSections = effectRecord.lore
    ? [
        {
          label: 'Effect',
          description: effectRecord.descriptionTemplate,
          record: descriptionRecord,
        },
        {
          label: 'Lore',
          description: effectRecord.lore,
          tone: 'lore' as const,
        },
      ]
    : undefined

  return {
    key: `dzone-relic:${record.id}:${effectRecord.id}`,
    name: effectRecord.name,
    label: variant?.label ?? '',
    description: effectRecord.descriptionTemplate,
    record: descriptionRecord,
    thumbnail: thumbnailSrc ? {src: thumbnailSrc, alt: effectRecord.name} : undefined,
    descriptionSections,
    navigationHref: `${record.route.canonicalPath}?variant=${encodeURIComponent(effectRecord.id)}`,
    navigationLabel: 'Open relic details',
  }
}

export async function loadDzoneRelicPopoverEntry({
  relicId,
  variantId,
  thumbnailSrc,
}: {
  relicId: string
  variantId?: string
  thumbnailSrc?: string
}): Promise<DatabasePopoverEntry | undefined> {
  const record = await loadRelicRecordById(relicId)
  return record ? buildDzoneRelicPopoverEntry({record, variantId, thumbnailSrc}) : undefined
}
