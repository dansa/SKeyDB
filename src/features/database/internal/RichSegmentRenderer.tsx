import type {AwakenerOverlayRecord, FullStats} from '@/domain/awakener-source-schema'
import type {DatabaseReferenceInfo} from '@/domain/database-reference-layer'
import {resolveDescriptionArg} from '@/domain/description-args'
import type {PublicDescriptionArg} from '@/domain/public-description-args'
import type {PublicFormulaContext} from '@/domain/public-formula-context'
import type {RichSegment, RichTextReferenceKind} from '@/domain/rich-text'
import {GameLoreMarkupText} from '@/ui/game-content/GameLoreMarkupText'

import {attachReferencePunctuation} from './rich-segment-punctuation'
import {RichDescriptionArgSegment} from './RichDescriptionArgSegment'
import {RichScalingSegment} from './RichScalingSegment'
import {MechanicToken, RealmToken, SkillToken, type ActivationEvent} from './RichSegmentTokens'
import {
  DATABASE_POPOVER_STAT_TOKEN_CLASS,
  DATABASE_REFERENCE_TOKEN_CLASS,
  DATABASE_STAT_TOKEN_CLASS,
} from './text-styles'

export type RichSegmentRendererVariant = 'inline' | 'popover'
export type {ActivationEvent}

interface RichSegmentRendererProps {
  segment: RichSegment
  variant: RichSegmentRendererVariant
  skillLevel: number
  stats: FullStats | null
  showVisibleScaling?: boolean
  showTagIcons?: boolean
  descriptionArgs?: Record<string, PublicDescriptionArg>
  formulaContext?: PublicFormulaContext
  descriptionRank?: number
  descriptionMaxRank?: number
  overlayByName?: ReadonlyMap<string, AwakenerOverlayRecord>
  referenceInfoById?: ReadonlyMap<string, DatabaseReferenceInfo>
  onSkillClick?: (
    name: string,
    event: ActivationEvent,
    referenceKind?: RichTextReferenceKind,
    referenceId?: string,
    referenceVariantId?: string,
  ) => void
  onMechanicClick?: (overlay: AwakenerOverlayRecord, event: ActivationEvent) => void
}

export function RichSegmentRenderer({
  punctuation,
  ...props
}: RichSegmentRendererProps & {punctuation?: string}) {
  const content = <RichSegmentContent {...props} />
  if (!punctuation) return content

  // Keep the punctuation out of the hit target and aligned with the label's last line.
  return (
    <span className='inline-flex max-w-full items-baseline-last [&>*:first-child]:min-w-0 [&>*:first-child]:wrap-anywhere [&>button]:text-left'>
      {content}
      <span className='shrink-0 whitespace-nowrap'>{punctuation}</span>
    </span>
  )
}

function RichSegmentContent({
  segment,
  variant,
  skillLevel,
  stats,
  showVisibleScaling = true,
  showTagIcons = true,
  descriptionArgs,
  formulaContext,
  descriptionRank,
  descriptionMaxRank,
  overlayByName,
  referenceInfoById,
  onSkillClick,
  onMechanicClick,
}: RichSegmentRendererProps) {
  switch (segment.type) {
    case 'text':
      return <GameLoreMarkupText text={segment.value} />

    case 'skill': {
      if (segment.referenceKind === 'overlay' && segment.referenceId) {
        const record = referenceInfoById?.get(segment.referenceId)?.record
        const overlay = record && 'overlayType' in record ? record : null
        return (
          <MechanicToken
            name={segment.name}
            overlayOverride={overlay}
            showTagIcons={showTagIcons}
            onMechanicClick={
              onMechanicClick ??
              (onSkillClick &&
                ((_overlay, event) => {
                  onSkillClick(segment.name, event, 'overlay', segment.referenceId)
                }))
            }
          />
        )
      }
      return (
        <SkillToken
          name={segment.name}
          onSkillClick={onSkillClick}
          referenceId={segment.referenceId}
          referenceKind={segment.referenceKind}
          referenceVariantId={segment.referenceVariantId}
        />
      )
    }

    case 'reference':
      return <span className={DATABASE_REFERENCE_TOKEN_CLASS}>{segment.name}</span>

    case 'stat':
      return (
        <span
          className={
            variant === 'popover' ? DATABASE_POPOVER_STAT_TOKEN_CLASS : DATABASE_STAT_TOKEN_CLASS
          }
        >
          {segment.name}
        </span>
      )

    case 'mechanic': {
      return (
        <MechanicToken
          name={segment.name}
          overlayByName={overlayByName}
          showTagIcons={showTagIcons}
          onMechanicClick={onMechanicClick}
        />
      )
    }

    case 'realm': {
      return (
        <RealmToken
          name={segment.name}
          overlayByName={overlayByName}
          onMechanicClick={onMechanicClick}
        />
      )
    }

    case 'scaling':
      return (
        <RichScalingSegment
          segment={segment}
          showVisibleScaling={showVisibleScaling}
          skillLevel={skillLevel}
          stats={stats}
          variant={variant}
        />
      )

    case 'descriptionArg': {
      const arg = descriptionArgs?.[segment.argKey]
      if (!arg) {
        return <>{`[${segment.channel ? `${segment.channel}:` : ''}${segment.argKey}]`}</>
      }

      return (
        <RichDescriptionArgSegment
          arg={arg}
          channel={segment.channel}
          formulaContext={formulaContext}
          maxRank={descriptionMaxRank}
          rank={descriptionRank ?? skillLevel}
          showVisibleScaling={showVisibleScaling}
          stats={stats}
          variant={variant}
        />
      )
    }

    case 'argPlural': {
      const arg = descriptionArgs?.[segment.argKey]
      if (!arg) {
        return <>{segment.plural}</>
      }

      return resolveRichDescriptionArgPluralText({
        arg,
        formulaContext,
        rank: descriptionRank ?? skillLevel,
        singular: segment.singular,
        plural: segment.plural,
        stats,
      })
    }

    case 'formatting': {
      const content = attachReferencePunctuation(segment.segments).map(
        ({segment: child, punctuation}, index) => (
          <RichSegmentRenderer
            descriptionArgs={descriptionArgs}
            formulaContext={formulaContext}
            descriptionMaxRank={descriptionMaxRank}
            descriptionRank={descriptionRank}
            key={`${segment.style}:${index.toString()}`}
            onMechanicClick={onMechanicClick}
            onSkillClick={onSkillClick}
            punctuation={punctuation}
            overlayByName={overlayByName}
            referenceInfoById={referenceInfoById}
            segment={child}
            showVisibleScaling={showVisibleScaling}
            showTagIcons={showTagIcons}
            skillLevel={skillLevel}
            stats={stats}
            variant={variant}
          />
        ),
      )
      return segment.style === 'italic' ? (
        <em className='italic'>{content}</em>
      ) : (
        <strong className='font-semibold'>{content}</strong>
      )
    }
  }
}

function resolveRichDescriptionArgPluralText({
  arg,
  formulaContext,
  rank,
  singular,
  plural,
  stats,
}: {
  arg: PublicDescriptionArg
  formulaContext: PublicFormulaContext | undefined
  rank: number
  singular: string
  plural: string
  stats: FullStats | null
}): string {
  const resolved = resolveDescriptionArg(arg, {rank, stats, formulaContext})
  const value = resolved.absoluteValue ?? resolved.totalValue ?? resolved.baseValue
  return value === 1 ? singular : plural
}
