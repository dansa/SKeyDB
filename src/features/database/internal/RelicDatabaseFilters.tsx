import type {RefObject} from 'react'

import {
  getRelicDatabaseCategoryFilterLabel,
  RELIC_DATABASE_CATEGORY_FILTER_IDS,
  type RelicDatabaseCategoryFilterId,
  getRelicDatabaseTierFilterLabel,
  RELIC_DATABASE_TIER_FILTER_IDS,
  type RelicDatabaseTierFilterId,
} from '@/domain/relic-database-browse-state'
import {
  getRelicDatabaseDisplayScopeLabel,
  RELIC_DATABASE_DISPLAY_SCOPE_IDS,
  type RelicDatabaseDisplayScopeId,
} from '@/domain/relic-database-display-scopes'
import {RELIC_SET_GROUPS} from '@/domain/relic-sets'
import {FilterChipButton} from '@/ui/filters/FilterChipButton'
import {FilterRow} from '@/ui/filters/FilterRow'
import {SearchInput} from '@/ui/search/SearchInput'

import {DatabaseAdvancedFilters} from './DatabaseAdvancedFilters'
import {CatalogFilterRow, CatalogMultiFilterRow} from './DatabaseChipPrimitives'

const CATEGORY_OPTIONS = RELIC_DATABASE_CATEGORY_FILTER_IDS.map((id) => ({
  id,
  label: getRelicDatabaseCategoryFilterLabel(id),
}))
const TIER_OPTIONS = RELIC_DATABASE_TIER_FILTER_IDS.map((id) => ({
  id,
  label: getRelicDatabaseTierFilterLabel(id),
}))
const DISPLAY_OPTIONS = RELIC_DATABASE_DISPLAY_SCOPE_IDS.map((id) => ({
  id,
  label: getRelicDatabaseDisplayScopeLabel(id),
  ariaLabel: `Display ${getRelicDatabaseDisplayScopeLabel(id)}`,
}))
interface RelicDatabaseFiltersProps {
  categoryFilter: RelicDatabaseCategoryFilterId
  displayScopes: readonly RelicDatabaseDisplayScopeId[]
  onCategoryFilterChange: (next: RelicDatabaseCategoryFilterId) => void
  onDisplayScopeToggle: (scope: RelicDatabaseDisplayScopeId) => void
  onQueryChange: (query: string) => void
  onSetFilterChange: (next: string | null) => void
  onTierFilterChange: (next: RelicDatabaseTierFilterId) => void
  query: string
  searchInputRef: RefObject<HTMLInputElement | null>
  setFilter: string | null
  tierFilter: RelicDatabaseTierFilterId
}

export function RelicDatabaseFilters({
  categoryFilter,
  displayScopes,
  onCategoryFilterChange,
  onDisplayScopeToggle,
  onQueryChange,
  onSetFilterChange,
  onTierFilterChange,
  query,
  searchInputRef,
  setFilter,
  tierFilter,
}: RelicDatabaseFiltersProps) {
  return (
    <div className='space-y-3 sm:space-y-3.5'>
      <SearchInput
        label='Search relics'
        onQueryChange={onQueryChange}
        placeholder='Name, set, category, or Awakener'
        query={query}
        searchInputRef={searchInputRef}
      />
      <CatalogFilterRow
        activeId={categoryFilter}
        defaultId='ALL'
        label='Category'
        onChange={onCategoryFilterChange}
        options={CATEGORY_OPTIONS}
      />
      <CatalogFilterRow
        activeId={tierFilter}
        defaultId='ALL'
        label='Variant'
        onChange={onTierFilterChange}
        options={TIER_OPTIONS}
      />
      <CatalogMultiFilterRow
        activeIds={displayScopes}
        label='Display'
        onToggle={onDisplayScopeToggle}
        options={DISPLAY_OPTIONS}
        visuallyHideLabel
      />
      {RELIC_SET_GROUPS.length > 0 ? (
        <DatabaseAdvancedFilters activeCount={setFilter ? 1 : 0}>
          {RELIC_SET_GROUPS.map(({label, options}) => (
            <FilterRow key={label} label={label}>
              {options.map((option) => (
                <FilterChipButton
                  active={setFilter === option.id}
                  key={option.id}
                  onClick={() => {
                    onSetFilterChange(setFilter === option.id ? null : option.id)
                  }}
                >
                  {option.label}
                </FilterChipButton>
              ))}
            </FilterRow>
          ))}
        </DatabaseAdvancedFilters>
      ) : null}
    </div>
  )
}
