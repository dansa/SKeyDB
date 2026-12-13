import {archiveMarkCurve, resolveAccountLevelCurveEntry} from './gameplay-math-metadata'
import {normalizePossePreviewRealmMastery, PURE_PRIMORDIA_MASTERY_BONUS} from './posse-preview'
import type {
  PublicComputedDescriptionArg,
  PublicPrimordiaPosseScaledComputedDescriptionArg,
  PublicScaledFormulaDescriptionArg,
  PublicScaledBaseFormula,
} from './public-description-args.schema'
import {buildPublicFormulaContext, type PublicFormulaContext} from './public-formula-context'

export type {PublicFormulaContext} from './public-formula-context'
export type {
  PublicComputedDescriptionArg,
  PublicDescriptionArg,
  PublicDescriptionArgStat,
  PublicDescriptionArgSubstatBonus,
  PublicFixedDescriptionArg,
  PublicFormulaKey,
  PublicLinearDescriptionArg,
  PublicRealmMasteryLinearComputedDescriptionArg,
  PublicPrimordiaPosseScaledComputedDescriptionArg,
  PublicScaledFormulaDescriptionArg,
  PublicScaledBaseFormula,
  PublicScaledCeilThenMultiplyComputedDescriptionArg,
  PublicScaledComputedDescriptionArg,
  PublicScalingDescriptionArg,
  PublicWheelRefinementLinearComputedDescriptionArg,
} from './public-description-args.schema'

export interface PublicFormulaEvaluation {
  resolved: boolean
  value: number | null
}

export interface PublicScaledFormulaBreakdown {
  title: string
  accountLevel: number
  baseLabel: string
  baseLabelPlacement: 'before' | 'after'
  baseValue: number
  ownedPosseCount: number | null
  archiveMarkBonusPercent: number | null
  ownedPosseMultiplier: number | null
  multiplier: number | null
}

function unresolved(): PublicFormulaEvaluation {
  return {
    resolved: false,
    value: null,
  }
}

function resolved(value: number): PublicFormulaEvaluation {
  if (!Number.isFinite(value)) {
    return unresolved()
  }

  return {
    resolved: true,
    value,
  }
}

function isPublicComputedDescriptionArg(value: unknown): value is PublicComputedDescriptionArg {
  if (!value || typeof value !== 'object') {
    return false
  }

  const candidate = value as {kind?: unknown; formulaKey?: unknown}
  return (
    candidate.kind === 'computed' &&
    (candidate.formulaKey === 'scaled' ||
      candidate.formulaKey === 'scaledCeilThenMultiply' ||
      candidate.formulaKey === 'wheelRefinementLinear' ||
      candidate.formulaKey === 'realmMasteryLinear' ||
      candidate.formulaKey === 'primordiaPosseScaled')
  )
}

export function resolveScaledBaseFormula(
  baseFormula: PublicScaledBaseFormula,
  context: PublicFormulaContext,
): PublicFormulaEvaluation {
  const resolvedContext = {...buildPublicFormulaContext(), ...context}
  const curve = resolveAccountLevelCurveEntry(resolvedContext.accountLevel)

  switch (baseFormula) {
    case 'accountStageGrowth':
      return resolved(curve.stageGrow)
    case 'somaticResearchHpMultiplier':
      return resolved(curve.hpMultiplier)
    case 'esotericResearchDepth':
      return resolved(curve.stageGrow)
    case 'occultResearchDepth':
      return resolved(curve.stageGrow * (curve.accountDamagePower / 100))
    case 'occultResearchMultiplier':
      return resolved(curve.accountDamagePower / 100)
  }

  return unresolved()
}

export function getPublicScaledFormulaBreakdown(
  arg: PublicScaledFormulaDescriptionArg,
  context: PublicFormulaContext = {},
): PublicScaledFormulaBreakdown {
  const resolvedContext = {...buildPublicFormulaContext(), ...context}
  const curve = resolveAccountLevelCurveEntry(resolvedContext.accountLevel)
  const count = resolvedContext.ownedPosseCount ?? 0
  const ownedPosseCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  const archiveMarkBonusPercent = archiveMarkCurve
    ? Math.min(
        archiveMarkCurve.maxPercent,
        Math.min(ownedPosseCount, archiveMarkCurve.firstTierCount) *
          archiveMarkCurve.firstTierPercent +
          Math.max(ownedPosseCount - archiveMarkCurve.firstTierCount, 0) *
            archiveMarkCurve.additionalPercent,
      )
    : Math.min(ownedPosseCount, 50)
  const ownedPosseMultiplier = 1 + archiveMarkBonusPercent / 100
  const multiplier =
    typeof arg.multiplier === 'number' && Number.isFinite(arg.multiplier) ? arg.multiplier : null

  switch (arg.baseFormula) {
    case 'accountStageGrowth':
      return {
        title: 'Account Growth Bonus',
        accountLevel: curve.accountLevel,
        baseLabel: 'base growth',
        baseLabelPlacement: 'after',
        baseValue: curve.stageGrow,
        ownedPosseCount: null,
        archiveMarkBonusPercent: null,
        ownedPosseMultiplier: null,
        multiplier,
      }
    case 'somaticResearchHpMultiplier':
      return {
        title: 'Forbidden Lore Scaling',
        accountLevel: curve.accountLevel,
        baseLabel: 'Somatic Research',
        baseLabelPlacement: 'before',
        baseValue: curve.hpMultiplier,
        ownedPosseCount: null,
        archiveMarkBonusPercent: null,
        ownedPosseMultiplier: null,
        multiplier,
      }
    case 'esotericResearchDepth':
      return {
        title: 'Forbidden Lore Scaling',
        accountLevel: curve.accountLevel,
        baseLabel: 'Esoteric Research',
        baseLabelPlacement: 'before',
        baseValue: curve.stageGrow,
        ownedPosseCount,
        archiveMarkBonusPercent,
        ownedPosseMultiplier,
        multiplier,
      }
    case 'occultResearchDepth':
      return {
        title: 'Forbidden Lore Scaling',
        accountLevel: curve.accountLevel,
        baseLabel: 'Occult Research',
        baseLabelPlacement: 'before',
        baseValue: curve.stageGrow * (curve.accountDamagePower / 100),
        ownedPosseCount,
        archiveMarkBonusPercent,
        ownedPosseMultiplier,
        multiplier,
      }
    case 'occultResearchMultiplier':
      return {
        title: 'Forbidden Lore Scaling',
        accountLevel: curve.accountLevel,
        baseLabel: 'Occult Research multiplier',
        baseLabelPlacement: 'before',
        baseValue: curve.accountDamagePower / 100,
        ownedPosseCount,
        archiveMarkBonusPercent,
        ownedPosseMultiplier,
        multiplier,
      }
  }
}

export function resolvePublicScaledFormulaValue(
  arg: PublicScaledFormulaDescriptionArg,
  baseValue: number,
): number | null {
  if (!Number.isFinite(baseValue)) {
    return null
  }

  if (arg.formulaKey === 'scaled') {
    const scaledValue =
      typeof arg.multiplier === 'number' && Number.isFinite(arg.multiplier)
        ? baseValue * arg.multiplier
        : baseValue
    const value = arg.rounding === 'ceil' ? Math.ceil(scaledValue) : scaledValue
    return Number.isFinite(value) ? value : null
  }

  const divisor = arg.divisor ?? 1
  if (!Number.isFinite(divisor) || divisor <= 0) {
    return null
  }

  const product = Math.ceil((baseValue * arg.multiplier) / divisor) * arg.postMultiplier
  const value = arg.rounding === 'ceil' ? Math.ceil(product) : product
  return Number.isFinite(value) ? value : null
}

export function getPrimordiaPosseScaling(
  bucket: PublicPrimordiaPosseScaledComputedDescriptionArg['scalingBucket'],
  context: PublicFormulaContext = {},
) {
  const preview = context.possePreview
  const enabled = preview?.primordiaChaos ?? true
  const pure = enabled && (preview?.pureRealm ?? context.primordiaAllChaosTeam ?? false)
  const masteryBonus = preview && pure ? PURE_PRIMORDIA_MASTERY_BONUS : 0
  const realmMastery = preview
    ? normalizePossePreviewRealmMastery(preview.realmMastery) + masteryBonus
    : (context.realmMasteryFinal ?? 0)
  const rate = bucket === 'offensive' ? 0.001 : 0.0005
  const bonus = enabled ? realmMastery * rate * (pure ? 2 : 1) : 0
  return {enabled, masteryBonus, realmMastery, rate, bonus}
}

export function resolvePrimordiaPosseScaledValue(
  arg: PublicPrimordiaPosseScaledComputedDescriptionArg,
  baseValue: number,
  context: PublicFormulaContext = {},
): number {
  const {bonus} = getPrimordiaPosseScaling(arg.scalingBucket, context)
  if (arg.rounding === 'floor') {
    // The shared fixed Shield/heal handler clamps both the base and final result.
    return Math.max(1, Math.floor(Math.max(1, baseValue) * (1 + bonus) + 1e-9))
  }
  const scaled = baseValue * (1 + bonus)
  return arg.rounding === 'none' ? scaled : Math.ceil(scaled - 1e-9)
}

export function resolvePrimordiaPosseBaseValue(
  arg: PublicPrimordiaPosseScaledComputedDescriptionArg,
  context: PublicFormulaContext,
): number | null {
  const base =
    arg.baseFormula === 'fixed'
      ? (arg.baseValue ?? 0)
      : resolveScaledBaseFormula(arg.baseFormula, context).value
  if (base === null) return null
  const scaled = base * (arg.multiplier ?? 1)
  return arg.baseFormula === 'fixed' || arg.baseRounding === 'none' ? scaled : Math.ceil(scaled)
}

export function evaluatePublicFormulaExpression(
  arg: unknown,
  context: PublicFormulaContext = {},
): PublicFormulaEvaluation {
  if (!isPublicComputedDescriptionArg(arg)) {
    return unresolved()
  }

  if (arg.formulaKey === 'scaled' || arg.formulaKey === 'scaledCeilThenMultiply') {
    const base = resolveScaledBaseFormula(arg.baseFormula, context)
    if (!base.resolved || base.value === null) {
      return unresolved()
    }

    const value = resolvePublicScaledFormulaValue(arg, base.value)
    return value === null ? unresolved() : resolved(value)
  }

  if (arg.formulaKey === 'realmMasteryLinear') {
    const resolvedContext = {...buildPublicFormulaContext(), ...context}
    const realmMasteryFinal = resolvedContext.realmMasteryFinal
    if (typeof realmMasteryFinal !== 'number' || !Number.isFinite(realmMasteryFinal)) {
      return unresolved()
    }

    const value = arg.baseValue + realmMasteryFinal * arg.perPoint
    return resolved(arg.rounding === 'ceil' ? Math.ceil(value) : value)
  }

  if (arg.formulaKey === 'primordiaPosseScaled') {
    const base = resolvePrimordiaPosseBaseValue(arg, context)
    return base === null
      ? unresolved()
      : resolved(resolvePrimordiaPosseScaledValue(arg, base, context))
  }

  const wheelRefinementLevel = context.wheelRefinementLevel
  if (typeof wheelRefinementLevel !== 'number' || !Number.isFinite(wheelRefinementLevel)) {
    return unresolved()
  }

  return resolved(arg.baseValue + wheelRefinementLevel * arg.perLevel)
}
