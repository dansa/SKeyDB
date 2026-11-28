import {
  Fragment,
  lazy,
  Suspense,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  type ReactNode,
} from 'react'

import {FaGear, FaXmark} from 'react-icons/fa6'

import {getAwakenerCardAsset, getAwakenerPortraitAsset} from '@/domain/awakener-assets'
import type {AwakenerForm, AwakenerForms} from '@/domain/awakener-forms'
import {type Awakener} from '@/domain/awakeners'
import {type AwakenerFullRecord} from '@/domain/awakeners-full'
import type {Covenant} from '@/domain/covenants'
import {
  DATABASE_AWAKENER_VISIBLE_TABS,
  resolveDatabaseAwakenerVisibleTab,
  type DatabaseAwakenerTab,
  type DatabaseAwakenerVisibleTab,
} from '@/domain/database-paths'
import {formatAwakenerNameForUi} from '@/domain/name-format'
import {isPreReleaseAwakener} from '@/domain/pre-release'
import {
  getAwakenerRealmBadge,
  getRealmAccent,
  getRealmLabel,
  type RealmBadge,
} from '@/domain/realms'
import type {Wheel} from '@/domain/wheels'
import type {DatabaseDetailResultNavigation} from '@/features/database/detail/database-detail-result-navigation'
import {DatabaseDetailResultNavigator} from '@/features/database/detail/DatabaseDetailResultNavigator'
import {DbDetailModalFrame} from '@/features/database/detail/DbDetailModalFrame'
import {PreReleaseDataNotice} from '@/features/database/detail/PreReleaseDataNotice'
import {ArtViewerOverlay} from '@/ui/modal/ArtViewerOverlay'

import {AwakenerDetailLore, type AwakenerLoreNavigation} from './AwakenerDetailLore'
import {AwakenerDetailOverview} from './AwakenerDetailOverview'
import {AwakenerDetailSearchBar} from './AwakenerDetailSearchBar'
import {AwakenerDetailSettingsPanel} from './AwakenerDetailSettingsPanel'
import {AwakenerDetailSidebar} from './AwakenerDetailSidebar'
import {AwakenerDetailUpgrades} from './AwakenerDetailUpgrades'
import {DatabasePopoverContext} from './database-popover-context'
import {DatabaseDetailTagStrip} from './DatabaseDetailTagStrip'
import {DatabasePopoverRoot} from './DatabasePopoverRoot'
import {getDescriptionFontScaleStyle} from './font-scale'
import {useAwakenerDetailModalState} from './useAwakenerDetailModalState'
import {suppressDetailEntitySearchCapture} from './useDetailEntitySearch'

interface AwakenerDetailModalProps {
  loreNavigation?: AwakenerLoreNavigation
  activeTab: DatabaseAwakenerTab
  awakener: Awakener
  awakeners: Awakener[]
  fullData: AwakenerFullRecord
  navigation?: DatabaseDetailResultNavigation | null
  onClose: () => void
  onTabChange: (tab: DatabaseAwakenerTab) => void
  onSelectAwakener?: (awakener: Awakener, tab: DatabaseAwakenerTab) => void
  onSelectWheel?: (wheel: Pick<Wheel, 'id' | 'name'>) => void
  onSelectCovenant?: (covenant: Pick<Covenant, 'id' | 'name'>) => void
}

const DATABASE_AWAKENER_TAB_LABELS: Record<DatabaseAwakenerVisibleTab, string> = {
  upgrades: 'Upgrades',
  skills: 'Skills',
  builds: 'Builds',
  lore: 'Lore',
  sprite: 'Sprite',
}

const TAB_CONTENT_LOADING_FALLBACK = <div className='py-3 text-sm text-slate-300'>Loading tab…</div>

const AwakenerDetailCards = lazy(() =>
  import('./AwakenerDetailCards').then((module) => ({default: module.AwakenerDetailCards})),
)
const AwakenerDetailSprite =
  import.meta.env.DEV || import.meta.env.VITE_SPRITE_ASSET_BASE_URL
    ? lazy(() =>
        import('@/features/database/sprite/AwakenerDetailSprite').then((module) => ({
          default: module.AwakenerDetailSprite,
        })),
      )
    : null
const AwakenerBuildsTab = lazy(() =>
  import('./AwakenerBuildsTab').then((module) => ({default: module.AwakenerBuildsTab})),
)

type AwakenerDetailModalState = ReturnType<typeof useAwakenerDetailModalState>
type AwakenerDetailSessionActions = AwakenerDetailModalState['session']['actions']
type AwakenerDetailSessionPreferences = AwakenerDetailModalState['session']['preferences']
type AwakenerDetailSessionRuntime = AwakenerDetailModalState['session']['runtime']
type AwakenerDetailPopoverRootProps = AwakenerDetailModalState['popoverRootProps']
type AwakenerDetailSettingsPanelProps = Parameters<typeof AwakenerDetailSettingsPanel>[0]
type AwakenerDetailFontScale = AwakenerDetailSessionPreferences['shared']['fontScale']

interface HeaderMetaItem {
  key: string
  label: string
  color?: string
}

interface AwakenerDetailActionChromeProps extends AwakenerDetailSettingsPanelProps {
  isSettingsOpen: boolean
  onClose: () => void
  onToggleSettings: () => void
  settingsRef: RefObject<HTMLDivElement | null>
}

function AwakenerDetailActionChrome({
  controls,
  isSettingsOpen,
  onClose,
  onPatchDefaultSelection,
  onToggleSettings,
  onUpdateAwakenerPreferences,
  onUpdateSharedPreferences,
  preferences,
  settingsRef,
  sharedPreferences,
}: AwakenerDetailActionChromeProps) {
  return (
    <div className='absolute top-3 right-3 z-10 flex items-center gap-1.5' ref={settingsRef}>
      <button
        aria-expanded={isSettingsOpen}
        aria-label='Open detail settings'
        className='inline-flex size-8 items-center justify-center text-slate-400 transition-colors hover:text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-200/30 focus-visible:outline-none motion-reduce:transition-none'
        data-detail-settings-trigger=''
        onClick={onToggleSettings}
        type='button'
      >
        <FaGear className='size-3.5' />
      </button>
      <button
        aria-label='Close detail'
        className='inline-flex size-8 items-center justify-center text-slate-400 transition-colors hover:text-amber-100 focus-visible:ring-2 focus-visible:ring-amber-200/30 focus-visible:outline-none motion-reduce:transition-none'
        onClick={onClose}
        type='button'
      >
        <FaXmark className='size-4' />
      </button>
      {isSettingsOpen ? (
        <AwakenerDetailSettingsPanel
          controls={controls}
          onPatchDefaultSelection={onPatchDefaultSelection}
          onUpdateAwakenerPreferences={onUpdateAwakenerPreferences}
          onUpdateSharedPreferences={onUpdateSharedPreferences}
          preferences={preferences}
          sharedPreferences={sharedPreferences}
        />
      ) : null}
    </div>
  )
}

interface AwakenerDetailTabsProps {
  activeTab: DatabaseAwakenerTab
  onTabChange: (tab: DatabaseAwakenerVisibleTab) => void
  tabPanelId: string
  tabsetId: string
}

function AwakenerDetailTabs({
  activeTab,
  onTabChange,
  tabPanelId,
  tabsetId,
}: AwakenerDetailTabsProps) {
  const tabButtonRefs = useRef<
    Partial<Record<DatabaseAwakenerVisibleTab, HTMLButtonElement | null>>
  >({})

  function focusTab(tab: DatabaseAwakenerVisibleTab) {
    tabButtonRefs.current[tab]?.focus()
  }

  function handleTabKeyDown(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    currentTab: DatabaseAwakenerVisibleTab,
  ) {
    const currentIndex = DATABASE_AWAKENER_VISIBLE_TABS.indexOf(currentTab)
    if (currentIndex === -1) {
      return
    }

    let nextTab: DatabaseAwakenerVisibleTab | null = null
    if (event.key === 'ArrowRight') {
      nextTab =
        DATABASE_AWAKENER_VISIBLE_TABS[(currentIndex + 1) % DATABASE_AWAKENER_VISIBLE_TABS.length]
    } else if (event.key === 'ArrowLeft') {
      nextTab =
        DATABASE_AWAKENER_VISIBLE_TABS[
          (currentIndex - 1 + DATABASE_AWAKENER_VISIBLE_TABS.length) %
            DATABASE_AWAKENER_VISIBLE_TABS.length
        ]
    } else if (event.key === 'Home') {
      nextTab = DATABASE_AWAKENER_VISIBLE_TABS[0]
    } else if (event.key === 'End') {
      nextTab = DATABASE_AWAKENER_VISIBLE_TABS[DATABASE_AWAKENER_VISIBLE_TABS.length - 1]
    }

    if (!nextTab) {
      return
    }

    event.preventDefault()
    onTabChange(nextTab)
    focusTab(nextTab)
  }

  return (
    <div
      aria-label='Awakener detail sections'
      className='database-scrollbar flex min-w-0 flex-nowrap gap-0.5 overflow-x-auto'
      role='tablist'
    >
      {DATABASE_AWAKENER_VISIBLE_TABS.map((tab) => (
        <button
          aria-controls={tabPanelId}
          aria-selected={activeTab === tab}
          className={`min-h-11 shrink-0 px-2 py-2 text-xs font-semibold tracking-wide uppercase transition-colors sm:px-3.5 ${
            activeTab === tab
              ? 'border-b-2 border-amber-200/70 text-amber-100'
              : 'border-b-2 border-transparent text-slate-400 hover:text-slate-200'
          }`}
          id={`${tabsetId}-tab-${tab}`}
          key={tab}
          onClick={() => {
            onTabChange(tab)
          }}
          onKeyDown={(event) => {
            handleTabKeyDown(event, tab)
          }}
          ref={(element) => {
            tabButtonRefs.current[tab] = element
          }}
          role='tab'
          tabIndex={activeTab === tab ? 0 : -1}
          type='button'
        >
          {DATABASE_AWAKENER_TAB_LABELS[tab]}
        </button>
      ))}
    </div>
  )
}

interface AwakenerDetailMobilePortraitProps {
  cardAsset: string | undefined
  displayName: string
  isMobileHeader: boolean
  onOpenFullArt: () => void
  portrait: string | undefined
}

function AwakenerDetailMobilePortrait({
  cardAsset,
  displayName,
  isMobileHeader,
  onOpenFullArt,
  portrait,
}: AwakenerDetailMobilePortraitProps) {
  const className = `h-14 w-14 shrink-0 overflow-hidden border border-slate-500/40 bg-linear-to-b from-slate-800 to-slate-900 ${
    isMobileHeader ? '' : 'hidden'
  }`
  const portraitContent = portrait ? (
    <img
      alt=''
      className='h-full w-full object-cover object-top'
      draggable={false}
      src={portrait}
    />
  ) : (
    <div className='h-full w-full bg-[radial-gradient(circle_at_50%_28%,rgba(125,165,215,0.18),rgba(6,12,24,0.92)_70%)]' />
  )

  return cardAsset ? (
    <button
      aria-label={`View full art for ${displayName}`}
      className={className}
      onClick={onOpenFullArt}
      type='button'
    >
      {portraitContent}
    </button>
  ) : (
    <div className={className}>{portraitContent}</div>
  )
}

interface AwakenerDetailHeaderProps {
  activeTab: DatabaseAwakenerTab
  awakener: Awakener
  cardAsset: string | undefined
  displayName: string
  formControls?: ReactNode
  headerMetaItems: HeaderMetaItem[]
  isMobileHeader: boolean
  onOpenFullArt: () => void
  onTabChange: (tab: DatabaseAwakenerVisibleTab) => void
  portrait: string | undefined
  realmBadge: RealmBadge | undefined
  tabPanelId: string
  tabsetId: string
}

function AwakenerDetailHeading({
  awakener,
  displayName,
  headerMetaItems,
  titleBadge,
  metaBadge,
  reserveActionSpace,
}: Pick<AwakenerDetailHeaderProps, 'awakener' | 'displayName' | 'headerMetaItems'> & {
  titleBadge?: ReactNode
  metaBadge?: ReactNode
  reserveActionSpace: boolean
}) {
  return (
    <div className={reserveActionSpace ? 'min-w-0 pr-20' : 'min-w-0'}>
      <div className='flex items-center gap-2'>
        <h3 className='ui-title text-xl text-amber-100'>{displayName}</h3>
        {titleBadge}
      </div>
      <p
        className={`mt-0.5 text-xs text-slate-400 ${metaBadge ? 'flex items-center gap-1.5' : ''}`}
      >
        {metaBadge}
        <span>
          {headerMetaItems.map((item, index) => (
            <span key={item.key}>
              {index > 0 ? <span className='mx-1.5 text-slate-600'>·</span> : null}
              <span style={item.color ? {color: item.color} : undefined}>{item.label}</span>
            </span>
          ))}
        </span>
      </p>
      <DatabaseDetailTagStrip
        className='mt-1.5 max-w-xl'
        itemKey={awakener.id}
        tags={awakener.tags}
      />
    </div>
  )
}

function AwakenerDetailRealmBadge({badge, size}: {badge?: RealmBadge; size: string}) {
  return badge ? (
    <img
      alt=''
      className={`${size} shrink-0 object-contain`}
      draggable={false}
      src={badge.src}
      title={badge.label}
    />
  ) : null
}

function AwakenerDetailHeader({
  activeTab,
  awakener,
  cardAsset,
  displayName,
  formControls,
  headerMetaItems,
  isMobileHeader,
  onOpenFullArt,
  onTabChange,
  portrait,
  realmBadge,
  tabPanelId,
  tabsetId,
}: AwakenerDetailHeaderProps) {
  const showPreReleaseNotice = awakener.unreleased === true || isPreReleaseAwakener(awakener)
  const hasMobileForm = Boolean(formControls) && isMobileHeader
  const reserveActionSpace = !formControls || !showPreReleaseNotice

  return (
    <div className='shrink-0 px-5 pt-4 pb-0 md:pt-5'>
      {showPreReleaseNotice ? <PreReleaseDataNotice /> : null}
      <div
        className={`flex gap-2.5 ${hasMobileForm ? 'items-start' : 'items-center'} ${reserveActionSpace && !hasMobileForm ? 'pr-20' : ''}`}
      >
        <AwakenerDetailMobilePortrait
          cardAsset={cardAsset}
          displayName={displayName}
          isMobileHeader={isMobileHeader}
          onOpenFullArt={onOpenFullArt}
          portrait={portrait}
        />
        {!isMobileHeader ? <AwakenerDetailRealmBadge badge={realmBadge} size='size-11' /> : null}
        <div
          className={`flex min-w-0 ${hasMobileForm ? 'flex-col items-start pt-1' : 'flex-wrap items-center gap-x-5'}`}
        >
          <AwakenerDetailHeading
            awakener={awakener}
            displayName={displayName}
            headerMetaItems={headerMetaItems}
            titleBadge={
              isMobileHeader && !hasMobileForm ? (
                <AwakenerDetailRealmBadge badge={realmBadge} size='size-6' />
              ) : null
            }
            metaBadge={
              hasMobileForm ? <AwakenerDetailRealmBadge badge={realmBadge} size='size-5' /> : null
            }
            reserveActionSpace={hasMobileForm && reserveActionSpace}
          />
          {formControls}
        </div>
      </div>
      <div className='mt-3 max-w-2xl'>
        <AwakenerDetailTabs
          activeTab={activeTab}
          onTabChange={onTabChange}
          tabPanelId={tabPanelId}
          tabsetId={tabsetId}
        />
      </div>
      <div className='mt-0 h-px w-3/4 bg-slate-700/50' />
    </div>
  )
}

function AwakenerFormSwitch({
  forms,
  selectedKey,
  onSelect,
}: {
  forms: AwakenerForms
  selectedKey: string | null
  onSelect: (key: string | null) => void
}) {
  const options = [{key: null, label: forms.baseLabel}, ...forms.alternatives]
  return (
    <div
      aria-label='Awakener form'
      className='flex max-w-full flex-wrap items-center gap-x-0.5 text-xs'
      role='group'
    >
      <span aria-hidden='true' className='mr-1 text-slate-400'>
        Form
      </span>
      {options.map(({key, label}, index) => (
        <Fragment key={key ?? 'base'}>
          {index > 0 ? (
            <span aria-hidden='true' className='text-slate-500'>
              /
            </span>
          ) : null}
          <button
            aria-pressed={selectedKey === key}
            className='group/form-option inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold text-slate-300 hover:text-amber-100 focus-visible:outline-2 focus-visible:outline-amber-200/70 aria-pressed:text-amber-100'
            onClick={() => {
              onSelect(key)
            }}
            type='button'
          >
            <span className='rounded-xs px-1.5 py-1 group-hover/form-option:bg-slate-800/60 group-aria-pressed/form-option:bg-amber-200/12'>
              {label}
            </span>
          </button>
        </Fragment>
      ))}
    </div>
  )
}

interface AwakenerDetailTabPanelContentProps {
  loreNavigation?: AwakenerLoreNavigation
  leadingContent?: ReactNode
  activeTab: DatabaseAwakenerTab
  areStatsExpanded: boolean
  awakener: Awakener
  fontScale: AwakenerDetailFontScale
  form?: AwakenerForm
  fullData: AwakenerFullRecord
  onStatsExpandedChange: (isExpanded: boolean) => void
  sessionActions: AwakenerDetailSessionActions
  sessionPreferences: AwakenerDetailSessionPreferences
  sessionRuntime: AwakenerDetailSessionRuntime
}

function AwakenerDetailTabPanelContent({
  loreNavigation,
  leadingContent,
  activeTab,
  areStatsExpanded,
  awakener,
  fontScale,
  form,
  fullData,
  onStatsExpandedChange,
  sessionActions,
  sessionPreferences,
  sessionRuntime,
}: AwakenerDetailTabPanelContentProps) {
  const {awakener: awakenerPreferences, shared: sharedPreferences} = sessionPreferences
  const {referenceLayer, resolvedSelection, resolvedStats, shellView} = sessionRuntime

  switch (activeTab) {
    case 'overview':
      return (
        <AwakenerDetailOverview
          awakener={awakener}
          areStatsExpanded={areStatsExpanded}
          fontScale={fontScale}
          fullData={fullData}
          onStatsExpandedChange={onStatsExpandedChange}
          scalingRecord={fullData}
          selection={resolvedSelection}
          stats={resolvedStats}
          substatScaling={fullData.substatScaling}
        />
      )

    case 'upgrades':
      return (
        <AwakenerDetailUpgrades
          form={form}
          leadingContent={leadingContent}
          awakener={awakener}
          fontScale={fontScale}
          referenceLayer={referenceLayer}
          shellView={shellView}
          showTagIcons={sharedPreferences.showTagIcons}
          showVisibleScaling={awakenerPreferences.showVisibleScaling}
        />
      )

    case 'skills':
      return (
        <Suspense fallback={TAB_CONTENT_LOADING_FALLBACK}>
          <AwakenerDetailCards
            form={form}
            leadingContent={leadingContent}
            onToggleEnlightenSlot={sessionActions.toggleEnlightenSlot}
            referenceLayer={referenceLayer}
            shellView={shellView}
            showTagIcons={sharedPreferences.showTagIcons}
            showVisibleScaling={awakenerPreferences.showVisibleScaling}
          />
        </Suspense>
      )

    case 'builds':
      return (
        <Suspense fallback={TAB_CONTENT_LOADING_FALLBACK}>
          <AwakenerBuildsTab awakenerId={awakener.id} />
        </Suspense>
      )

    case 'lore':
      return (
        <AwakenerDetailLore awakener={awakener} fullData={fullData} navigation={loreNavigation} />
      )

    case 'sprite':
      return AwakenerDetailSprite ? (
        <Suspense fallback={TAB_CONTENT_LOADING_FALLBACK}>
          <AwakenerDetailSprite awakener={awakener} form={form} />
        </Suspense>
      ) : (
        <div className='grid h-full place-items-center p-5 text-center text-sm text-slate-300'>
          No sprite is available for {formatAwakenerNameForUi(form?.name ?? awakener.name)} yet.
        </div>
      )

    case 'teams':
      return null
  }
}

interface AwakenerDetailBodyProps {
  loreNavigation?: AwakenerLoreNavigation
  activeTab: DatabaseAwakenerTab
  areStatsExpanded: boolean
  awakener: Awakener
  cardAsset: string | undefined
  displayName: string
  fontScale: AwakenerDetailFontScale
  form?: AwakenerForm
  formControls?: ReactNode
  fullData: AwakenerFullRecord
  headerMetaItems: HeaderMetaItem[]
  isMobileHeader: boolean
  onOpenFullArt: () => void
  onStatsExpandedChange: (isExpanded: boolean) => void
  onTabChange: (tab: DatabaseAwakenerVisibleTab) => void
  popoverRootProps: AwakenerDetailPopoverRootProps
  portrait: string | undefined
  realmBadge: RealmBadge | undefined
  sessionActions: AwakenerDetailSessionActions
  sessionPreferences: AwakenerDetailSessionPreferences
  sessionRuntime: AwakenerDetailSessionRuntime
  tabPanelId: string
  tabsetId: string
}

function getDetailBodyLayout(activeTab: DatabaseAwakenerTab) {
  const usesProfileSidebar =
    activeTab === 'overview' || activeTab === 'lore' || activeTab === 'sprite'
  const usesIndexedReader =
    activeTab === 'lore' || activeTab === 'skills' || activeTab === 'upgrades'
  const ownsPanelScroll = usesIndexedReader || activeTab === 'sprite'
  let overflowClass = 'overflow-y-auto p-5 pr-8 lg:pr-16'
  if (ownsPanelScroll) overflowClass = 'overflow-hidden'
  else if (activeTab === 'overview')
    overflowClass = 'overflow-y-auto px-5 pt-0 pb-5 md:overflow-hidden md:p-5 md:pr-5 lg:pr-5'
  return {
    usesProfileSidebar,
    usesIndexedReader,
    contentClassName: `database-scrollbar min-h-0 flex-1 ${overflowClass}`,
    panelClassName:
      ownsPanelScroll || activeTab === 'overview' ? 'h-full min-h-0 max-w-none' : 'max-w-2xl',
  }
}

function AwakenerDetailBody({
  loreNavigation,
  activeTab,
  areStatsExpanded,
  awakener,
  cardAsset,
  displayName,
  fontScale,
  form,
  formControls,
  fullData,
  headerMetaItems,
  isMobileHeader,
  onOpenFullArt,
  onStatsExpandedChange,
  onTabChange,
  popoverRootProps,
  portrait,
  realmBadge,
  sessionActions,
  sessionPreferences,
  sessionRuntime,
  tabPanelId,
  tabsetId,
}: AwakenerDetailBodyProps) {
  const {resolvedControls, resolvedSelection, resolvedStats} = sessionRuntime
  const {usesProfileSidebar, usesIndexedReader, contentClassName, panelClassName} =
    getDetailBodyLayout(activeTab)
  const statsNote = form ? 'Before rebirth bonuses' : undefined
  const mobileControls =
    isMobileHeader && !usesProfileSidebar ? (
      <div className='mb-4'>
        <AwakenerDetailSidebar
          awakener={awakener}
          areStatsExpanded={areStatsExpanded}
          collapseProgression={Boolean(form) && usesIndexedReader}
          compact
          controls={resolvedControls}
          onPatchSelection={sessionActions.patchSelection}
          onStatsExpandedChange={onStatsExpandedChange}
          scalingRecord={fullData}
          selection={resolvedSelection}
          stats={resolvedStats}
          statsNote={statsNote}
          substatScaling={fullData.substatScaling}
        />
      </div>
    ) : null

  return (
    <div className='flex min-h-0 min-w-0 flex-1'>
      {!isMobileHeader ? (
        <aside className='database-scrollbar w-56 shrink-0 overflow-y-auto border-r border-slate-700/40 p-4 lg:w-64'>
          <AwakenerDetailSidebar
            awakener={awakener}
            areStatsExpanded={areStatsExpanded}
            controls={resolvedControls}
            formArt={form && cardAsset ? {asset: cardAsset, name: displayName} : undefined}
            onOpenFullArt={cardAsset ? onOpenFullArt : undefined}
            onPatchSelection={sessionActions.patchSelection}
            onStatsExpandedChange={onStatsExpandedChange}
            profile={fullData.profile}
            scalingRecord={fullData}
            selection={resolvedSelection}
            stats={resolvedStats}
            statsNote={statsNote}
            substatScaling={fullData.substatScaling}
            variant={usesProfileSidebar ? 'profile' : 'progression'}
          />
        </aside>
      ) : null}

      <div className='flex min-h-0 min-w-0 flex-1 flex-col'>
        <AwakenerDetailHeader
          activeTab={activeTab}
          awakener={awakener}
          cardAsset={cardAsset}
          displayName={displayName}
          formControls={formControls}
          headerMetaItems={headerMetaItems}
          isMobileHeader={isMobileHeader}
          onOpenFullArt={onOpenFullArt}
          onTabChange={onTabChange}
          portrait={portrait}
          realmBadge={realmBadge}
          tabPanelId={tabPanelId}
          tabsetId={tabsetId}
        />

        <div className={contentClassName}>
          {!usesIndexedReader ? mobileControls : null}

          <div
            aria-labelledby={`${tabsetId}-tab-${activeTab}`}
            className={panelClassName}
            id={tabPanelId}
            role='tabpanel'
            tabIndex={0}
          >
            <AwakenerDetailTabPanelContent
              loreNavigation={loreNavigation}
              key={awakener.id}
              leadingContent={usesIndexedReader ? mobileControls : undefined}
              activeTab={activeTab}
              areStatsExpanded={areStatsExpanded}
              awakener={awakener}
              fontScale={fontScale}
              form={form}
              fullData={fullData}
              onStatsExpandedChange={onStatsExpandedChange}
              sessionActions={sessionActions}
              sessionPreferences={sessionPreferences}
              sessionRuntime={sessionRuntime}
            />
          </div>
          <DatabasePopoverRoot {...popoverRootProps} fontScale={fontScale} />
        </div>
      </div>
    </div>
  )
}

export function AwakenerDetailModal({
  loreNavigation,
  activeTab: routeActiveTab,
  awakener,
  awakeners,
  fullData,
  navigation = null,
  onClose,
  onTabChange,
  onSelectAwakener,
  onSelectWheel,
  onSelectCovenant,
}: AwakenerDetailModalProps) {
  const [isArtViewerOpen, setIsArtViewerOpen] = useState(false)
  const [areStatsExpanded, setAreStatsExpanded] = useState(false)
  const [formSelection, setFormSelection] = useState<{ownerId: string; key: string | null} | null>(
    null,
  )
  const tabsetId = useId()
  const {
    activeSearchIndex,
    activeTab,
    handleModalCancel,
    handleOverlayClick,
    handlePanelKeyDown,
    handleSearchInputKeyDown,
    handleSearchQueryChange,
    handleSelectAwakenerFromSearch,
    isMobileHeader,
    isSearchOpen,
    isSettingsOpen,
    openSearch,
    panelRef,
    popoverContextValue,
    popoverRootProps,
    searchContainerRef,
    searchInputRef,
    searchQuery,
    searchResults,
    setActiveTab,
    setIsSettingsOpen,
    session,
    settingsRef,
  } = useAwakenerDetailModalState({
    activeTab: resolveDatabaseAwakenerVisibleTab(routeActiveTab),
    awakeners,
    fullData,
    onClose,
    onSelectAwakener,
    onSelectCovenant,
    onSelectWheel,
    onTabChange,
  })
  const {
    actions: sessionActions,
    preferences: sessionPreferences,
    runtime: sessionRuntime,
  } = session
  const {awakener: awakenerPreferences, shared: sharedPreferences} = sessionPreferences
  const fontScale = sharedPreferences.fontScale
  const {resolvedControls} = sessionRuntime

  const form =
    formSelection?.ownerId === awakener.id
      ? fullData.forms?.alternatives.find(({key}) => key === formSelection.key)
      : undefined
  const displayName = formatAwakenerNameForUi(form?.name ?? awakener.name)
  const realmAccent = getRealmAccent(awakener.realm)
  const realmBadge = getAwakenerRealmBadge(awakener)
  const realmLabel = getRealmLabel(awakener.realm)
  const assetKey = form?.assetKey ?? awakener.name
  const cardAsset = getAwakenerCardAsset(assetKey)
  const portrait = getAwakenerPortraitAsset(assetKey)
  const tabPanelId = `${tabsetId}-panel`
  const fullArtAlt = `${displayName} full art`
  const headerMetaItems = [
    {key: 'realm', label: realmLabel, color: realmAccent},
    {
      key: 'type',
      label: awakener.type ? awakener.type.charAt(0) + awakener.type.slice(1).toLowerCase() : '—',
    },
    awakener.faction ? {key: 'faction', label: awakener.faction} : null,
  ].filter((item): item is {key: string; label: string; color?: string} => item !== null)

  return (
    <DbDetailModalFrame
      ariaLabel={`${displayName} details`}
      header={
        <>
          <div className='shrink-0'>
            <AwakenerDetailSearchBar
              activeIndex={activeSearchIndex}
              containerRef={searchContainerRef}
              inputRef={searchInputRef}
              isOpen={isSearchOpen}
              onInputKeyDown={handleSearchInputKeyDown}
              onInputFocus={() => {
                if (searchQuery.trim().length > 0) {
                  openSearch()
                }
              }}
              onQueryChange={handleSearchQueryChange}
              onSelectAwakener={handleSelectAwakenerFromSearch}
              query={searchQuery}
              results={searchResults}
            />
          </div>
          <DatabaseDetailResultNavigator navigation={navigation} />
        </>
      }
      onOverlayClick={handleOverlayClick}
      onPanelKeyDown={handlePanelKeyDown}
      onCancel={handleModalCancel}
      panelRef={panelRef}
      shellStyle={getDescriptionFontScaleStyle(fontScale)}
      shellClassName='h-[calc(100dvh-1.5rem)] sm:h-[calc(100dvh-2rem)] md:h-[calc(100dvh-2.5rem)] lg:h-[calc(100dvh-3rem)]'
    >
      <div className='relative flex min-h-0 flex-1 overflow-hidden border border-amber-200/55 bg-slate-950/[.97] shadow-[0_18px_50px_rgba(2,6,23,0.72)]'>
        <AwakenerDetailActionChrome
          controls={resolvedControls}
          isSettingsOpen={isSettingsOpen}
          onClose={onClose}
          onPatchDefaultSelection={sessionActions.patchDefaultSelection}
          onToggleSettings={() => {
            setIsSettingsOpen((previous) => !previous)
          }}
          onUpdateAwakenerPreferences={sessionActions.updateAwakenerPreferences}
          onUpdateSharedPreferences={sessionActions.updateSharedPreferences}
          preferences={awakenerPreferences}
          settingsRef={settingsRef}
          sharedPreferences={sharedPreferences}
        />
        <DatabasePopoverContext.Provider value={popoverContextValue}>
          <AwakenerDetailBody
            loreNavigation={loreNavigation}
            activeTab={activeTab}
            areStatsExpanded={areStatsExpanded}
            awakener={awakener}
            cardAsset={cardAsset}
            displayName={displayName}
            fontScale={fontScale}
            form={form}
            formControls={
              fullData.forms ? (
                <AwakenerFormSwitch
                  forms={fullData.forms}
                  selectedKey={form?.key ?? null}
                  onSelect={(key) => {
                    setFormSelection({ownerId: awakener.id, key})
                    if (
                      activeTab !== 'skills' &&
                      activeTab !== 'upgrades' &&
                      activeTab !== 'sprite'
                    ) {
                      setActiveTab('skills')
                    }
                  }}
                />
              ) : undefined
            }
            fullData={fullData}
            headerMetaItems={headerMetaItems}
            isMobileHeader={isMobileHeader}
            onOpenFullArt={() => {
              setIsArtViewerOpen(true)
            }}
            onStatsExpandedChange={setAreStatsExpanded}
            onTabChange={setActiveTab}
            popoverRootProps={popoverRootProps}
            portrait={portrait}
            realmBadge={realmBadge}
            sessionActions={sessionActions}
            sessionPreferences={sessionPreferences}
            sessionRuntime={sessionRuntime}
            tabPanelId={tabPanelId}
            tabsetId={tabsetId}
          />
        </DatabasePopoverContext.Provider>
      </div>
      {isArtViewerOpen && cardAsset ? (
        <ArtViewerOverlay
          alt={fullArtAlt}
          onMount={suppressDetailEntitySearchCapture}
          onClose={() => {
            setIsArtViewerOpen(false)
          }}
          src={cardAsset}
        />
      ) : null}
    </DbDetailModalFrame>
  )
}
