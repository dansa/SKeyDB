import {
  getAwakenerScalingSubstatFilterChipLabel,
  type AwakenerScalingSubstatFilter,
} from '@/domain/awakener-scaling-substats'
import {
  getAvailabilityFilterLabel,
  getGenderFilterLabel,
  getTypeFilterLabel,
  type AvailabilityFilterId,
  type DatabaseBrowseState,
  type GenderFilterId,
  type GameplayFactionFilterId,
  type RarityFilterId,
  type RealmFilterId,
  type TypeFilterId,
} from '@/domain/database-browse-state'
import {getRealmLabel} from '@/domain/realms'
import {
  getRelicDatabaseCategoryFilterLabel,
  type RelicDatabaseBrowseState,
  type RelicDatabaseCategoryFilterId,
  getRelicDatabaseTierFilterLabel,
  type RelicDatabaseTierFilterId,
} from '@/domain/relic-database-browse-state'
import {getRelicSetLabel} from '@/domain/relic-sets'
import {
  getPosseDatabaseRealmFilterLabel,
  getPosseDatabaseTypeFilterLabel,
  type CovenantDatabaseBrowseState,
  type PosseDatabaseBrowseState,
  type PosseDatabaseRealmFilterId,
  type PosseDatabaseTypeFilterId,
} from '@/domain/simple-artifact-database-browse-state'
import {wheelMainstatFilterOptions} from '@/domain/wheel-mainstat-filters'
import type {
  WheelsDatabaseBrowseState,
  WheelsDatabaseRarityFilterId,
  WheelsDatabaseRealmFilterId,
} from '@/domain/wheels-database-browse-state'
import {getWheelAvailabilityFilterLabel} from '@/domain/wheels-database-browse-state'
import type {ActiveFilterChip} from '@/ui/filters/ActiveFilterChips'

interface AwakenerActiveFilterActions {
  clearQuery: () => void
  setRealmFilter: (next: RealmFilterId) => void
  setRarityFilter: (next: RarityFilterId) => void
  setTypeFilter: (next: TypeFilterId) => void
  setGenderFilter: (next: GenderFilterId) => void
  setAvailabilityFilter: (next: AvailabilityFilterId) => void
  setGameplayFactionFilters: (next: GameplayFactionFilterId[]) => void
  setScalingSubstatFilters: (next: AwakenerScalingSubstatFilter[]) => void
}

interface PosseActiveFilterActions {
  clearQuery: () => void
  setRealmFilter: (next: PosseDatabaseRealmFilterId) => void
  setTypeFilter: (next: PosseDatabaseTypeFilterId) => void
}

interface CovenantActiveFilterActions {
  clearQuery: () => void
}

interface WheelActiveFilterActions {
  setAvailabilityFilter: (next: WheelsDatabaseBrowseState['availabilityFilter']) => void
  clearQuery: () => void
  setRealmFilter: (next: WheelsDatabaseRealmFilterId) => void
  setRarityFilter: (next: WheelsDatabaseRarityFilterId) => void
  setMainstatFilter: (next: WheelsDatabaseBrowseState['mainstatFilter']) => void
}

interface RelicActiveFilterActions {
  clearQuery: () => void
  setCategoryFilter: (next: RelicDatabaseCategoryFilterId) => void
  setRelicSetFilter: (next: string | null) => void
  setTierFilter: (next: RelicDatabaseTierFilterId) => void
}

export function buildAwakenerActiveFilterChips(
  state: Pick<
    DatabaseBrowseState,
    | 'query'
    | 'realmFilter'
    | 'rarityFilter'
    | 'typeFilter'
    | 'genderFilter'
    | 'availabilityFilter'
    | 'gameplayFactionFilters'
    | 'scalingSubstatFilters'
  >,
  actions: AwakenerActiveFilterActions,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = []

  const trimmedQuery = state.query.trim()
  if (trimmedQuery.length > 0) {
    chips.push({
      key: 'query',
      label: `Search: "${trimmedQuery}"`,
      onClear: actions.clearQuery,
    })
  }

  if (state.realmFilter !== 'ALL') {
    chips.push({
      key: 'realm',
      label: getRealmLabel(state.realmFilter),
      onClear: () => {
        actions.setRealmFilter('ALL')
      },
    })
  }

  if (state.rarityFilter !== 'ALL') {
    chips.push({
      key: 'rarity',
      label: state.rarityFilter,
      onClear: () => {
        actions.setRarityFilter('ALL')
      },
    })
  }

  if (state.typeFilter !== 'ALL') {
    chips.push({
      key: 'type',
      label: getTypeFilterLabel(state.typeFilter),
      onClear: () => {
        actions.setTypeFilter('ALL')
      },
    })
  }

  if (state.genderFilter !== 'ALL') {
    chips.push({
      key: 'gender',
      label: getGenderFilterLabel(state.genderFilter),
      onClear: () => {
        actions.setGenderFilter('ALL')
      },
    })
  }

  if (state.availabilityFilter !== 'ALL') {
    chips.push({
      key: 'availability',
      label: getAvailabilityFilterLabel(state.availabilityFilter),
      onClear: () => {
        actions.setAvailabilityFilter('ALL')
      },
    })
  }

  for (const faction of state.gameplayFactionFilters) {
    chips.push({
      key: `faction-${faction}`,
      label: faction,
      onClear: () => {
        actions.setGameplayFactionFilters([])
      },
    })
  }

  for (const substat of state.scalingSubstatFilters) {
    chips.push({
      key: `scaling-${substat.key}-${substat.role}`,
      label: getAwakenerScalingSubstatFilterChipLabel(substat),
      onClear: () => {
        actions.setScalingSubstatFilters(
          state.scalingSubstatFilters.filter((value) => value.key !== substat.key),
        )
      },
    })
  }

  return chips
}

export function buildPosseActiveFilterChips(
  state: PosseDatabaseBrowseState,
  actions: PosseActiveFilterActions,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = []

  const trimmedQuery = state.query.trim()
  if (trimmedQuery.length > 0) {
    chips.push({
      key: 'query',
      label: `Search: "${trimmedQuery}"`,
      onClear: actions.clearQuery,
    })
  }

  if (state.realmFilter !== 'ALL') {
    chips.push({
      key: 'realm',
      label: getPosseDatabaseRealmFilterLabel(state.realmFilter),
      onClear: () => {
        actions.setRealmFilter('ALL')
      },
    })
  }

  if (state.typeFilter !== 'ALL') {
    chips.push({
      key: 'type',
      label: getPosseDatabaseTypeFilterLabel(state.typeFilter),
      onClear: () => {
        actions.setTypeFilter('ALL')
      },
    })
  }

  return chips
}

export function buildCovenantActiveFilterChips(
  state: CovenantDatabaseBrowseState,
  actions: CovenantActiveFilterActions,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = []
  const trimmedQuery = state.query.trim()

  if (trimmedQuery.length > 0) {
    chips.push({
      key: 'query',
      label: `Search: "${trimmedQuery}"`,
      onClear: actions.clearQuery,
    })
  }

  return chips
}

export function buildWheelActiveFilterChips(
  state: Pick<
    WheelsDatabaseBrowseState,
    'query' | 'realmFilter' | 'rarityFilter' | 'mainstatFilter' | 'availabilityFilter'
  >,
  actions: WheelActiveFilterActions,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = []

  if (state.availabilityFilter !== 'ALL') {
    chips.push({
      key: 'availability',
      label: getWheelAvailabilityFilterLabel(state.availabilityFilter),
      onClear: () => {
        actions.setAvailabilityFilter('ALL')
      },
    })
  }

  const trimmedQuery = state.query.trim()
  if (trimmedQuery.length > 0) {
    chips.push({
      key: 'query',
      label: `Search: "${trimmedQuery}"`,
      onClear: actions.clearQuery,
    })
  }

  if (state.realmFilter !== 'ALL') {
    chips.push({
      key: 'realm',
      label: getRealmLabel(state.realmFilter),
      onClear: () => {
        actions.setRealmFilter('ALL')
      },
    })
  }

  if (state.rarityFilter !== 'ALL') {
    chips.push({
      key: 'rarity',
      label: state.rarityFilter,
      onClear: () => {
        actions.setRarityFilter('ALL')
      },
    })
  }

  if (state.mainstatFilter !== 'ALL') {
    const mainstatLabel =
      wheelMainstatFilterOptions.find((entry) => entry.id === state.mainstatFilter)?.label ??
      state.mainstatFilter
    chips.push({
      key: 'mainstat',
      label: mainstatLabel,
      onClear: () => {
        actions.setMainstatFilter('ALL')
      },
    })
  }

  return chips
}

export function buildRelicActiveFilterChips(
  state: Pick<RelicDatabaseBrowseState, 'query' | 'categoryFilter' | 'setFilter' | 'tierFilter'>,
  actions: RelicActiveFilterActions,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = []
  const trimmedQuery = state.query.trim()

  if (trimmedQuery) {
    chips.push({key: 'query', label: `Search: "${trimmedQuery}"`, onClear: actions.clearQuery})
  }
  if (state.categoryFilter !== 'ALL') {
    chips.push({
      key: 'category',
      label: getRelicDatabaseCategoryFilterLabel(state.categoryFilter),
      onClear: () => {
        actions.setCategoryFilter('ALL')
      },
    })
  }

  if (state.tierFilter !== 'ALL') {
    chips.push({
      key: 'tier',
      label: getRelicDatabaseTierFilterLabel(state.tierFilter),
      onClear: () => {
        actions.setTierFilter('ALL')
      },
    })
  }
  const setLabel = state.setFilter ? getRelicSetLabel(state.setFilter) : undefined
  if (setLabel) {
    chips.push({
      key: 'set',
      label: setLabel,
      onClear: () => {
        actions.setRelicSetFilter(null)
      },
    })
  }
  return chips
}
