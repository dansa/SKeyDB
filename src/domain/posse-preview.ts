export interface PossePreviewSettings {
  primordiaChaos: boolean
  pureRealm: boolean
  realmMastery: number
}

export const DEFAULT_POSSE_PREVIEW: PossePreviewSettings = {
  primordiaChaos: false,
  pureRealm: false,
  realmMastery: 0,
}

export const PURE_PRIMORDIA_MASTERY_BONUS = 250
export const MAX_POSSE_PREVIEW_REALM_MASTERY =
  Math.floor(Number.MAX_SAFE_INTEGER / 2) - PURE_PRIMORDIA_MASTERY_BONUS

export function normalizePossePreviewRealmMastery(value: number): number {
  return Number.isFinite(value)
    ? Math.min(MAX_POSSE_PREVIEW_REALM_MASTERY, Math.max(0, Math.floor(value)))
    : 0
}
