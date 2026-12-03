import {lazy, Suspense, useState} from 'react'

import {FaXmark} from 'react-icons/fa6'
import {Link} from 'react-router'

import type {
  AwakenerEnlightenRecord,
  AwakenerOverlayRecord,
  DerivedSkillRecord,
  FullStats,
} from '@/domain/awakener-source-schema'
import {resolveDatabaseReferenceInfoById} from '@/domain/database-reference-info'
import {
  type DatabaseReferenceInfo,
  type ResolvedDatabaseReferenceLayer,
} from '@/domain/database-reference-layer'
import {buildDatabaseRichDescriptionText} from '@/domain/database-rich-text'
import {resolveDescriptionTemplate} from '@/domain/description-args'
import type {PublicFormulaContext} from '@/domain/public-formula-context'
import {GameLoreMarkupText} from '@/ui/game-content/GameLoreMarkupText'

import {AwakenerEnlightenInfluenceBadges} from './AwakenerEnlightenInfluenceBadges'
import type {DatabasePopoverDescriptionRankContext} from './database-popover-context'
import {needsLazyReferenceHydration} from './database-popover-controller-model'
import type {
  DatabaseReferenceEntry,
  KeyedDatabaseReferenceEntry,
  OpenDatabaseReferenceToken,
} from './database-reference-entry'
import type {DatabaseRichTextContentProps} from './DatabaseRichTextContent'
import {scaledFontStyle} from './font-scale'
import {DATABASE_ENTRY_TITLE_CLASS} from './text-styles'

const DatabaseRichTextContent = lazy(() =>
  import('./DatabaseRichTextContent').then((module) => ({default: module.DatabaseRichTextContent})),
)

export type DatabaseReferencePopoverEntry = DatabaseReferenceEntry

interface DatabaseReferencePopoverProps {
  entry: DatabaseReferencePopoverEntry
  selectedEnlightenSlot?: AwakenerEnlightenRecord['slot'] | null
  onToggleEnlightenSlot?: (slot: AwakenerEnlightenRecord['slot']) => void
  referenceLayer?: ResolvedDatabaseReferenceLayer | null
  formulaContext?: PublicFormulaContext
  stats: FullStats | null
  onClose: () => void
  onInfoEntryClick?: (entry: KeyedDatabaseReferenceEntry) => void
  onSkillTokenClick: OpenDatabaseReferenceToken
  onMechanicTokenClick: (
    overlay: AwakenerOverlayRecord,
    rankContext?: DatabasePopoverDescriptionRankContext,
  ) => void
  onNavigate?: () => void
  layerIndex?: number
  layerCount?: number
  showVisibleScaling?: boolean
  showTagIcons?: boolean
}

function isDerivedRecord(record: DatabaseReferenceEntry['record']): record is DerivedSkillRecord {
  return Boolean(record && 'childDerivedSkillIds' in record)
}

function getRelatedReferences(
  referenceLayer: ResolvedDatabaseReferenceLayer | null,
  record: DatabaseReferenceEntry['record'],
): DatabaseReferenceInfo[] {
  if (!referenceLayer || !isDerivedRecord(record) || record.nodeKind !== 'group') {
    return []
  }

  return [...record.childDerivedSkillIds, ...(record.childPosseIds ?? [])]
    .map((childId) => resolveDatabaseReferenceInfoById(referenceLayer, childId))
    .filter((entry): entry is DatabaseReferenceInfo => entry !== null)
}

function getRelatedReferencePreview(entry: DatabaseReferenceInfo): string {
  return entry.description
    .replace(/<(?:Italic|Bold):([^<>]*)>/gi, '$1')
    .replace(
      /\{(?:derived(?:-skill)?|overlay|skill|relic|orison):([^{}]+)\}/gi,
      (_, payload: string) => payload.slice(payload.lastIndexOf('|') + 1),
    )
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildRelatedReferenceEntry(entry: DatabaseReferenceInfo): KeyedDatabaseReferenceEntry {
  return {
    key: `${entry.kind}:${entry.id}`,
    name: entry.name,
    label: entry.label,
    description: entry.description,
    keywordFooterText: entry.keywordFooterText,
    record: entry.record,
    descriptionRank: entry.descriptionRank,
    descriptionMaxRank: entry.descriptionMaxRank,
    influenceBadges: entry.influenceBadges,
  }
}

function descriptionSectionClassName(tone: 'default' | 'lore' | undefined): string {
  return [
    'leading-relaxed text-slate-400',
    tone === 'lore' ? 'font-["Droid_Serif"] italic text-slate-300/88' : '',
  ]
    .filter(Boolean)
    .join(' ')
}

function TextWithBreaksFallback({text}: {text: string}) {
  const [firstPart, ...remainingParts] = getTextPartsWithKeys(text)

  return (
    <span>
      <span key={firstPart.key}>{firstPart.text}</span>
      {remainingParts.flatMap((part) => [
        <br key={`br:${part.key}`} />,
        <span key={part.key}>{part.text}</span>,
      ])}
    </span>
  )
}

function getTextPartsWithKeys(text: string): {key: string; text: string}[] {
  const occurrencesByText = new Map<string, number>()
  return text.split('\n').map((part) => {
    const occurrence = occurrencesByText.get(part) ?? 0
    occurrencesByText.set(part, occurrence + 1)
    return {key: `${part}:${String(occurrence)}`, text: part}
  })
}

function buildReferenceDescriptionFallbackText({
  description,
  formulaContext,
  keywordFooterText,
  rank,
  record,
  stats,
}: {
  description: string
  formulaContext?: PublicFormulaContext
  keywordFooterText?: string
  rank?: number
  record?: DatabaseReferenceEntry['record']
  stats: FullStats | null
}): string {
  const fallbackSourceText = record
    ? resolveDescriptionTemplate(record.descriptionTemplate, record.descriptionArgs, {
        rank,
        stats,
        formulaContext,
      })
    : description

  return buildDatabaseRichDescriptionText(fallbackSourceText, keywordFooterText)
}

interface DatabaseReferencePopoverHeaderProps {
  entry: DatabaseReferencePopoverEntry
  onClose: () => void
  onNavigate?: () => void
  onSkillTokenClick: (
    name: string,
    referenceKind?: DatabaseReferenceInfo['kind'],
    referenceId?: string,
    referenceVariantId?: string,
  ) => void
  onToggleEnlightenSlot?: (slot: AwakenerEnlightenRecord['slot']) => void
  selectedEnlightenSlot: AwakenerEnlightenRecord['slot'] | null
}

function DatabaseReferencePopoverHeader({
  entry,
  onClose,
  onNavigate,
  onSkillTokenClick,
  onToggleEnlightenSlot,
  selectedEnlightenSlot,
}: DatabaseReferencePopoverHeaderProps) {
  return (
    <div className='flex items-start justify-between px-3 pt-2.5 pb-1.5'>
      {entry.thumbnail ? (
        <img
          alt={entry.thumbnail.alt ?? ''}
          aria-hidden={entry.thumbnail.alt ? undefined : true}
          className='mr-2 size-10 shrink-0 border border-slate-700/55 bg-slate-900/70 object-contain'
          draggable={false}
          src={entry.thumbnail.src}
        />
      ) : null}
      <div
        className='min-w-0 flex-1 cursor-grab select-none active:cursor-grabbing'
        data-popover-drag-handle=''
      >
        {onNavigate && !entry.navigationLabel ? (
          <button
            className={`${DATABASE_ENTRY_TITLE_CLASS} transition-colors hover:text-amber-100`}
            onClick={() => {
              onClose()
              onNavigate()
            }}
            style={scaledFontStyle(12)}
            type='button'
          >
            <GameLoreMarkupText keyPrefix='database-popover-title-link' text={entry.name} /> ↗
          </button>
        ) : (
          <p className={DATABASE_ENTRY_TITLE_CLASS} style={scaledFontStyle(12)}>
            <GameLoreMarkupText keyPrefix='database-popover-title' text={entry.name} />
          </p>
        )}
        {entry.label ? (
          <p className='text-slate-400/86' style={scaledFontStyle(entry.labelSegments ? 11 : 10)}>
            {entry.labelSegments
              ? entry.labelSegments.map((segment, index) => (
                  <span
                    className={segment.tone === 'value' ? 'text-amber-100/72' : undefined}
                    key={`${segment.text}:${index.toString()}`}
                  >
                    {segment.text}
                  </span>
                ))
              : entry.label}
          </p>
        ) : null}
        {entry.navigationHref && entry.navigationLabel ? (
          <Link
            className='mt-1 inline-block text-[10px] tracking-[0.16em] text-amber-100/80 uppercase transition-colors hover:text-amber-50 focus-visible:ring-2 focus-visible:ring-amber-200/30 focus-visible:outline-none'
            onClick={onClose}
            style={scaledFontStyle(10)}
            to={entry.navigationHref}
          >
            {entry.navigationLabel} ↗
          </Link>
        ) : onNavigate && entry.navigationLabel ? (
          <button
            className='mt-1 text-[10px] tracking-[0.16em] text-amber-100/80 uppercase transition-colors hover:text-amber-50'
            onClick={() => {
              onClose()
              onNavigate()
            }}
            style={scaledFontStyle(10)}
            type='button'
          >
            {entry.navigationLabel} ↗
          </button>
        ) : null}
        {(entry.influenceBadges?.length ?? 0) > 0 ? (
          <div className='mt-1'>
            <AwakenerEnlightenInfluenceBadges
              influenceBadges={entry.influenceBadges ?? []}
              openMode='nested'
              onOpenReferenceName={onSkillTokenClick}
              onToggleEnlightenSlot={onToggleEnlightenSlot}
              selectedEnlightenSlot={selectedEnlightenSlot}
            />
          </div>
        ) : null}
      </div>
      <button
        aria-label='Close database popover'
        className='-mt-1 -mr-1 ml-1 inline-flex size-8 shrink-0 items-center justify-center text-slate-500 transition-colors hover:text-amber-100 focus-visible:text-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200/30'
        onClick={onClose}
        type='button'
      >
        <FaXmark className='size-3' />
      </button>
    </div>
  )
}

function DatabaseReferenceAttributes({
  rows,
}: {
  rows: NonNullable<DatabaseReferencePopoverEntry['attributeRows']>
}) {
  if (rows.length === 0) {
    return null
  }

  return (
    <div className='mb-3 space-y-0.5 border-b border-slate-700/35 pb-2.5 text-[11px] leading-relaxed text-slate-400/86'>
      {rows.map((row) => (
        <div
          className='flex min-w-0 flex-wrap items-baseline gap-x-2'
          key={`${row.label}:${row.value}`}
        >
          {row.iconSrc ? (
            <img
              alt=''
              aria-hidden
              className='size-4 shrink-0 object-contain opacity-90'
              draggable={false}
              src={row.iconSrc}
            />
          ) : null}
          <span className='text-slate-500/95'>{row.label}</span>
          <span className='text-amber-100/72'>{row.value}</span>
        </div>
      ))}
    </div>
  )
}

interface DatabaseReferenceDescriptionProps {
  contentProps: DatabaseRichTextContentProps
  entry: DatabaseReferencePopoverEntry
  formulaContext?: PublicFormulaContext
  stats: FullStats | null
}

function DatabaseReferenceDescription({
  contentProps,
  entry,
  formulaContext,
  stats,
}: DatabaseReferenceDescriptionProps) {
  const descriptionSections = entry.descriptionSections ?? []
  if (descriptionSections.length > 0) {
    return (
      <div className='space-y-3'>
        {descriptionSections.map((section) => {
          const sectionFallbackText = buildReferenceDescriptionFallbackText({
            description: section.description,
            formulaContext,
            rank: entry.descriptionRank,
            record: section.record,
            stats,
          })
          return (
            <div key={section.label}>
              <p
                className='ui-title mb-1 text-[12px] text-amber-100/82'
                style={scaledFontStyle(12)}
              >
                {section.label}
              </p>
              <p className={descriptionSectionClassName(section.tone)} style={scaledFontStyle(11)}>
                <Suspense
                  fallback={
                    sectionFallbackText ? (
                      <TextWithBreaksFallback text={sectionFallbackText} />
                    ) : null
                  }
                >
                  <DatabaseRichTextContent
                    {...contentProps}
                    record={section.record}
                    text={section.description}
                  />
                </Suspense>
              </p>
            </div>
          )
        })}
      </div>
    )
  }

  const fallbackText = buildReferenceDescriptionFallbackText({
    description: entry.description,
    formulaContext,
    keywordFooterText: entry.keywordFooterText,
    rank: entry.descriptionRank,
    record: entry.record,
    stats,
  })
  return (
    <p className='leading-relaxed text-slate-400' style={scaledFontStyle(11)}>
      <Suspense fallback={fallbackText ? <TextWithBreaksFallback text={fallbackText} /> : null}>
        <DatabaseRichTextContent {...contentProps} />
      </Suspense>
    </p>
  )
}

function DatabaseReferenceDetailLinks({
  entry,
  onInfoEntryClick,
}: {
  entry: DatabaseReferencePopoverEntry
  onInfoEntryClick?: (entry: KeyedDatabaseReferenceEntry) => void
}) {
  const detailLinks = entry.detailLinks ?? []
  if (detailLinks.length === 0 || !onInfoEntryClick) {
    return null
  }

  return (
    <div className='mt-3 border-t border-slate-700/45 pt-2.5'>
      <p
        className='mb-2 text-[10px] tracking-[0.18em] text-slate-500 uppercase'
        style={scaledFontStyle(10)}
      >
        More Details
      </p>
      <div className='space-y-1.5'>
        {detailLinks.map((detailLink) => (
          <button
            className='block w-full border border-slate-700/45 bg-slate-900/45 px-2.5 py-2 text-left transition-colors hover:border-amber-200/40 hover:bg-slate-900/75'
            key={detailLink.entry.key}
            onClick={() => {
              onInfoEntryClick(detailLink.entry)
            }}
            type='button'
          >
            <span className='block text-[11px] text-slate-200' style={scaledFontStyle(11)}>
              {detailLink.label}
            </span>
            <span
              className='mt-0.5 block truncate text-[10px] text-slate-500'
              style={scaledFontStyle(10)}
            >
              {detailLink.entry.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function DatabaseRelatedReferences({
  entry,
  onInfoEntryClick,
  onSkillTokenClick,
  referenceLayer,
}: {
  entry: DatabaseReferencePopoverEntry
  onInfoEntryClick?: (entry: KeyedDatabaseReferenceEntry) => void
  onSkillTokenClick: OpenDatabaseReferenceToken
  referenceLayer: ResolvedDatabaseReferenceLayer | null
}) {
  const relatedReferences = getRelatedReferences(referenceLayer, entry.record)
  const [loadStates, setLoadStates] = useState<Record<string, 'loading' | 'failed' | undefined>>({})
  if (relatedReferences.length === 0) {
    return null
  }

  return (
    <div className='mt-3 border-t border-slate-700/45 pt-2.5'>
      <p
        className='mb-2 text-[10px] tracking-[0.18em] text-slate-500 uppercase'
        style={scaledFontStyle(10)}
      >
        Related Skills
      </p>
      <div className='space-y-1.5'>
        {relatedReferences.map((relatedEntry) => (
          <button
            className='block w-full border border-slate-700/45 bg-slate-900/45 px-2.5 py-2 text-left transition-colors hover:border-amber-200/40 hover:bg-slate-900/75'
            aria-busy={loadStates[relatedEntry.id] === 'loading'}
            aria-disabled={loadStates[relatedEntry.id] === 'loading'}
            key={relatedEntry.id}
            onClick={() => {
              if (loadStates[relatedEntry.id] === 'loading') {
                return
              }
              const lazy = needsLazyReferenceHydration(relatedEntry)
              if (onInfoEntryClick && !lazy) {
                onInfoEntryClick(buildRelatedReferenceEntry(relatedEntry))
                return
              }
              if (lazy) {
                setLoadStates((current) => ({...current, [relatedEntry.id]: 'loading'}))
              }
              onSkillTokenClick(
                relatedEntry.name,
                relatedEntry.kind,
                relatedEntry.id,
                relatedEntry.variantId,
                lazy
                  ? (loaded) => {
                      setLoadStates((current) => ({
                        ...current,
                        [relatedEntry.id]: loaded ? undefined : 'failed',
                      }))
                    }
                  : undefined,
              )
            }}
            type='button'
          >
            <span className='block text-[11px] text-slate-200' style={scaledFontStyle(11)}>
              {relatedEntry.name}
            </span>
            <span
              className='mt-0.5 block truncate text-[10px] text-slate-500'
              aria-live='polite'
              style={scaledFontStyle(10)}
            >
              {loadStates[relatedEntry.id] === 'loading'
                ? 'Loading details…'
                : loadStates[relatedEntry.id] === 'failed'
                  ? 'Could not load details. Select again to retry.'
                  : getRelatedReferencePreview(relatedEntry)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

interface DatabaseReferencePopoverBodyProps {
  contentProps: DatabaseRichTextContentProps
  entry: DatabaseReferencePopoverEntry
  formulaContext?: PublicFormulaContext
  onInfoEntryClick?: (entry: KeyedDatabaseReferenceEntry) => void
  onSkillTokenClick: OpenDatabaseReferenceToken
  referenceLayer: ResolvedDatabaseReferenceLayer | null
  stats: FullStats | null
}

function DatabaseReferencePopoverBody({
  contentProps,
  entry,
  formulaContext,
  onInfoEntryClick,
  onSkillTokenClick,
  referenceLayer,
  stats,
}: DatabaseReferencePopoverBodyProps) {
  return (
    <div className='px-3 pb-3'>
      <DatabaseReferenceAttributes rows={entry.attributeRows ?? []} />
      <DatabaseReferenceDescription
        contentProps={contentProps}
        entry={entry}
        formulaContext={formulaContext}
        stats={stats}
      />
      <DatabaseReferenceDetailLinks entry={entry} onInfoEntryClick={onInfoEntryClick} />
      <DatabaseRelatedReferences
        entry={entry}
        onInfoEntryClick={onInfoEntryClick}
        onSkillTokenClick={onSkillTokenClick}
        referenceLayer={referenceLayer}
      />
    </div>
  )
}

export function DatabaseReferencePopover({
  entry,
  selectedEnlightenSlot = null,
  onToggleEnlightenSlot,
  referenceLayer = null,
  formulaContext,
  stats,
  onClose,
  onInfoEntryClick,
  onSkillTokenClick,
  onMechanicTokenClick,
  onNavigate,
  layerIndex = 0,
  layerCount = 1,
  showVisibleScaling = true,
  showTagIcons = true,
}: DatabaseReferencePopoverProps) {
  const isTopLayer = layerIndex === layerCount - 1
  const containerClass = isTopLayer
    ? 'bg-slate-950/[.985] shadow-[0_18px_40px_rgba(2,6,23,0.78)]'
    : 'bg-slate-950/[.95] shadow-[0_10px_24px_rgba(2,6,23,0.58)]'
  const contentProps: DatabaseRichTextContentProps = {
    text: entry.description,
    record: entry.record,
    keywordFooterText: entry.keywordFooterText,
    descriptionRank: entry.descriptionRank,
    descriptionMaxRank: entry.descriptionMaxRank,
    formulaContext,
    referenceLayer,
    showVisibleScaling,
    showTagIcons,
    skillLevel: entry.descriptionRank ?? 1,
    stats,
    variant: 'popover',
    onMechanicClick: (overlay) => {
      onMechanicTokenClick(overlay, {
        descriptionRank: entry.descriptionRank,
        descriptionMaxRank: entry.descriptionMaxRank,
        descriptionRankMode: entry.descriptionRankMode,
      })
    },
    onSkillClick: (skillName, _event, referenceKind, referenceId, referenceVariantId) => {
      onSkillTokenClick(skillName, referenceKind, referenceId, referenceVariantId)
    },
  }

  return (
    <div
      className={`w-full border border-amber-200/35 ${containerClass}`}
      onClick={(event) => {
        event.stopPropagation()
      }}
      onMouseDown={(event) => {
        event.stopPropagation()
      }}
    >
      <DatabaseReferencePopoverHeader
        entry={entry}
        onClose={onClose}
        onNavigate={onNavigate}
        onSkillTokenClick={onSkillTokenClick}
        onToggleEnlightenSlot={onToggleEnlightenSlot}
        selectedEnlightenSlot={selectedEnlightenSlot}
      />
      <DatabaseReferencePopoverBody
        contentProps={contentProps}
        entry={entry}
        formulaContext={formulaContext}
        onInfoEntryClick={onInfoEntryClick}
        onSkillTokenClick={onSkillTokenClick}
        referenceLayer={referenceLayer}
        stats={stats}
      />
    </div>
  )
}
