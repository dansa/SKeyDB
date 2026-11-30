import {lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore} from 'react'

import {Link, Navigate, NavLink, Route, Routes, useLocation} from 'react-router'

import {getBrowserLocalStorage} from '@/domain/storage'
import {getDatabaseRouteBoundaryKey} from '@/features/database/detail/database-detail-history'

import {AppUpdateNotice} from './features/app-update/AppUpdateNotice'
import {LoadingIncidentNotice} from './features/app-update/LoadingIncidentNotice'
import {RouteErrorBoundary} from './features/app-update/RouteErrorBoundary'
import {useAppUpdateNotice} from './features/app-update/useAppUpdateNotice'
import {useLoadingIncident} from './features/app-update/useLoadingIncident'
import {
  isBuilderV2Default,
  setBuilderV2Default,
} from './features/builder-v2/builder-v2-default-preference'
import {DatabaseRouteElements} from './features/database/routes'
import {DomainMigrationNotice} from './features/migration/DomainMigrationNotice'
import {HomePage} from './pages/HomePage'
import {ScrollToTopButton} from './ui/navigation/ScrollToTopButton'

const BuilderPage = lazy(() =>
  import('./features/builder/BuilderPage').then((module) => ({default: module.BuilderPage})),
)
const BuilderV2Page = lazy(() =>
  import('./features/builder-v2/BuilderV2Page').then((module) => ({
    default: module.BuilderV2Page,
  })),
)
const CollectionPage = lazy(() =>
  import('./features/collection/CollectionPage').then((module) => ({
    default: module.CollectionPage,
  })),
)
const TimelinePage = lazy(() =>
  import('./pages/TimelinePage').then((module) => ({default: module.TimelinePage})),
)
const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((module) => ({default: module.AboutPage})),
)
const DZonePage = lazy(() =>
  import('./pages/DZonePage').then((module) => ({default: module.DZonePage})),
)
const DZoneHistoryPage = lazy(() =>
  import('./pages/DZoneHistoryPage').then((module) => ({default: module.DZoneHistoryPage})),
)
const MigrationReceivePage = lazy(() =>
  import('./features/migration/MigrationReceivePage').then((module) => ({
    default: module.MigrationReceivePage,
  })),
)
const MigrationExportPage = lazy(() =>
  import('./features/migration/MigrationExportPage').then((module) => ({
    default: module.MigrationExportPage,
  })),
)

interface NavItem {
  label: string
  to: string
  isActive?: (pathname: string) => boolean
  showInMobileNav?: boolean
}

const NAV_ITEMS: NavItem[] = [
  {label: 'Home', to: '/'},
  {
    label: 'Database',
    to: '/database',
    showInMobileNav: true,
  },
  {label: 'Events', to: '/timeline', showInMobileNav: true},
  {label: 'D-Zone', to: '/d-zone', showInMobileNav: true},
  {
    label: 'Builder',
    to: '/builder',
    isActive: (pathname) => pathname === '/builder' || pathname === '/builder-v2',
    showInMobileNav: true,
  },
  {label: 'Collection', to: '/collection', showInMobileNav: true},
  {label: 'About', to: '/about', showInMobileNav: true},
]

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.showInMobileNav)
const BASE_MOBILE_VISIBLE_ITEM_COUNT = 2
const COMPACT_MOBILE_VISIBLE_ITEM_COUNT = 3
const DESKTOP_NAV_QUERY = '(min-width: 48rem)'

function App() {
  const location = useLocation()
  const {key: locationKey, pathname, search} = location
  const navigationPathname = pathname.toLowerCase().replace(/\/+$/, '') || '/'
  const locationState: unknown = location.state
  const appUpdateNotice = useAppUpdateNotice()
  const loadingIncident = useLoadingIncident({pathname})
  const [storage] = useState(() => getBrowserLocalStorage())
  const [builderV2Default, setBuilderV2DefaultState] = useState(() => isBuilderV2Default(storage))
  const [mobileNavOpenLocationKey, setMobileNavOpenLocationKey] = useState<string | null>(null)
  const mobileNavButtonRef = useRef<HTMLButtonElement>(null)
  const compactMobileNavVisible = useMediaQuery('(min-width: 30rem)')
  const mobileVisibleItemCount = compactMobileNavVisible
    ? COMPACT_MOBILE_VISIBLE_ITEM_COUNT
    : BASE_MOBILE_VISIBLE_ITEM_COUNT
  const mobileQuickNavItems = MOBILE_NAV_ITEMS.slice(0, mobileVisibleItemCount)
  const mobileOverflowItems = MOBILE_NAV_ITEMS.slice(mobileVisibleItemCount)
  const mobileNavOpen = mobileNavOpenLocationKey === locationKey
  const routeErrorBoundaryKey = getDatabaseRouteBoundaryKey(pathname, locationState)

  // Mobile overflow state is keyed by the router location; this effect only wires Escape while open.
  useEffect(() => {
    if (!mobileNavOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setMobileNavOpenLocationKey(null)
        mobileNavButtonRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [mobileNavOpen])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

    const mediaQuery = window.matchMedia(DESKTOP_NAV_QUERY)
    const closeOnDesktop = () => {
      if (mediaQuery.matches) {
        setMobileNavOpenLocationKey(null)
      }
    }

    mediaQuery.addEventListener('change', closeOnDesktop)
    return () => {
      mediaQuery.removeEventListener('change', closeOnDesktop)
    }
  }, [])

  function isNavActive(item: NavItem): boolean {
    if (item.isActive) return item.isActive(navigationPathname)
    return (
      navigationPathname === item.to ||
      (item.to !== '/' && navigationPathname.startsWith(`${item.to}/`))
    )
  }

  const activeHiddenMobileOverflowItem = mobileOverflowItems.find((item) => isNavActive(item))
  const redirectToBuilderV2 = builderV2Default && !isClassicBuilderRequest(search)
  const isBuilderV2Route = navigationPathname === '/builder-v2'
  const showBuilderVersionBar =
    isBuilderV2Route || (navigationPathname === '/builder' && !redirectToBuilderV2)

  const toggleDefaultBuilder = () => {
    const nextDefault = !builderV2Default
    setBuilderV2Default(storage, nextDefault)
    setBuilderV2DefaultState(nextDefault)
  }

  return (
    <div className='app-shell min-h-dvh text-slate-100'>
      <a className='skip-link' href='#main-content'>
        Skip to content
      </a>
      <header className='site-header'>
        <div className='site-header-inner'>
          <div className='site-header-bar'>
            <NavLink
              aria-label='SKeyDB home'
              className='site-brand'
              onClick={() => {
                setMobileNavOpenLocationKey(null)
              }}
              to='/'
            >
              <span className='site-brand-title ui-title'>SKeyDB</span>
              <span className='site-brand-subtitle'>Morimens Database</span>
            </NavLink>

            <div className='site-mobile-actions'>
              <nav
                aria-label='Primary navigation mobile quick links'
                className='site-mobile-quick-nav'
              >
                {mobileQuickNavItems.map((item) => (
                  <Link
                    aria-current={isNavActive(item) ? 'page' : undefined}
                    className={mobileQuickNavClassName(isNavActive(item))}
                    key={item.label}
                    onClick={() => {
                      setMobileNavOpenLocationKey(null)
                    }}
                    to={item.to}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>

              <button
                aria-controls='mobile-primary-navigation'
                aria-expanded={mobileNavOpen}
                className={mobileMenuButtonClassName(Boolean(activeHiddenMobileOverflowItem))}
                onClick={() => {
                  setMobileNavOpenLocationKey((openKey) =>
                    openKey === locationKey ? null : locationKey,
                  )
                }}
                ref={mobileNavButtonRef}
                type='button'
              >
                <span>{mobileNavOpen ? 'Close' : 'More'}</span>
                <span aria-hidden className='site-menu-mark'>
                  <span />
                  <span />
                </span>
              </button>
            </div>

            <nav aria-label='Primary navigation desktop' className='site-desktop-nav'>
              {NAV_ITEMS.map((item) => (
                <Link
                  aria-current={isNavActive(item) ? 'page' : undefined}
                  className={desktopNavClassName(isNavActive(item))}
                  key={item.label}
                  to={item.to}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <nav
            aria-hidden={!mobileNavOpen}
            aria-label='Primary navigation mobile'
            className={`mobile-site-nav ${mobileNavOpen ? 'mobile-site-nav-open' : ''}`}
            id='mobile-primary-navigation'
            inert={!mobileNavOpen ? true : undefined}
          >
            {mobileOverflowItems.map((item) => (
              <Link
                aria-current={isNavActive(item) ? 'page' : undefined}
                className={mobileOverflowNavClassName(isNavActive(item), item.to === '/about')}
                key={item.label}
                onClick={() => {
                  setMobileNavOpenLocationKey(null)
                }}
                to={item.to}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      {pathname !== '/' ? <DomainMigrationNotice routePathname={pathname} /> : null}
      {appUpdateNotice.available && (
        <AppUpdateNotice onDismiss={appUpdateNotice.dismiss} onRefresh={appUpdateNotice.refresh} />
      )}
      {loadingIncident.incident ? (
        <LoadingIncidentNotice
          incident={loadingIncident.incident}
          onRefresh={loadingIncident.refresh}
        />
      ) : null}

      <main
        className='mx-auto w-full max-w-[1240px] px-4 py-4 sm:px-5 md:py-5 lg:px-8'
        id='main-content'
      >
        {showBuilderVersionBar ? (
          <BuilderVersionBar
            builderV2Default={builderV2Default}
            isV2={isBuilderV2Route}
            onToggleDefault={toggleDefaultBuilder}
          />
        ) : null}
        <RouteErrorBoundary
          key={routeErrorBoundaryKey}
          onError={(error, errorInfo) => {
            loadingIncident.reportLoadingError(error, 'react-boundary', errorInfo.componentStack)
          }}
          resetKey={locationKey}
        >
          <Suspense
            fallback={<div className='px-2 py-6 text-sm text-slate-300'>Loading page…</div>}
          >
            <Routes>
              <Route element={<HomePage />} path='/' />
              {DatabaseRouteElements}
              <Route element={<TimelinePage />} path='/timeline' />
              <Route element={<AboutPage />} path='/about' />
              <Route element={<DZonePage />} path='/d-zone' />
              <Route element={<DZoneHistoryPage />} path='/d-zone/history' />
              <Route
                element={
                  redirectToBuilderV2 ? <Navigate replace to='/builder-v2' /> : <BuilderPage />
                }
                path='/builder'
              />
              <Route element={<BuilderV2Page />} path='/builder-v2' />
              <Route element={<CollectionPage />} path='/collection' />
              <Route element={<MigrationReceivePage />} path='/migrate' />
              <Route element={<MigrationExportPage />} path='/migrate/export' />
              <Route element={<Navigate replace to='/' />} path='*' />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </main>
      <ScrollToTopButton routeKey={locationKey} />
    </div>
  )
}

const BUILDER_VERSION_CONTROL_CLASS =
  'ui-compact-control inline-flex min-h-10 items-center justify-center px-3 text-xs font-semibold'
const BUILDER_VERSION_CURRENT_CLASS = `${BUILDER_VERSION_CONTROL_CLASS} builder-version-current`

function BuilderVersionBar({
  builderV2Default,
  isV2,
  onToggleDefault,
}: {
  builderV2Default: boolean
  isV2: boolean
  onToggleDefault: () => void
}) {
  return (
    <div className='mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border-subtle)] pb-2'>
      <nav aria-label='Builder version' className='flex flex-wrap gap-2'>
        {isV2 ? (
          <Link className={BUILDER_VERSION_CONTROL_CLASS} to='/builder?classic=1'>
            Classic Builder
          </Link>
        ) : (
          <span aria-current='page' className={BUILDER_VERSION_CURRENT_CLASS}>
            Classic Builder
          </span>
        )}
        {isV2 ? (
          <span aria-current='page' className={BUILDER_VERSION_CURRENT_CLASS}>
            Builder V2
          </span>
        ) : (
          <Link className={BUILDER_VERSION_CONTROL_CLASS} to='/builder-v2'>
            Builder V2
          </Link>
        )}
      </nav>
      {isV2 ? (
        <button className={BUILDER_VERSION_CONTROL_CLASS} onClick={onToggleDefault} type='button'>
          {builderV2Default ? 'Use classic by default' : 'Make V2 default'}
        </button>
      ) : null}
    </div>
  )
}

function isClassicBuilderRequest(search: string): boolean {
  return new URLSearchParams(search).get('classic') === '1'
}

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => undefined
      }

      const mediaQuery = window.matchMedia(query)
      mediaQuery.addEventListener('change', onStoreChange)
      return () => {
        mediaQuery.removeEventListener('change', onStoreChange)
      }
    },
    [query],
  )
  const getSnapshot = useCallback(
    () =>
      typeof window === 'undefined' || typeof window.matchMedia !== 'function'
        ? false
        : window.matchMedia(query).matches,
    [query],
  )

  return useSyncExternalStore(subscribe, getSnapshot, getServerMediaQuerySnapshot)
}

function getServerMediaQuerySnapshot(): boolean {
  return false
}

function desktopNavClassName(active: boolean): string {
  return `site-nav-link ${active ? 'site-nav-link--active' : 'site-nav-link--inactive'}`
}

function mobileQuickNavClassName(active: boolean): string {
  return [
    'site-nav-link',
    'site-mobile-quick-link',
    active ? 'site-nav-link--active' : 'site-nav-link--inactive',
  ].join(' ')
}

function mobileOverflowNavClassName(active: boolean, separated: boolean): string {
  return [
    'site-mobile-overflow-link',
    active ? 'site-mobile-overflow-link--active' : 'site-mobile-overflow-link--inactive',
    separated ? 'site-mobile-overflow-link--separated' : '',
  ].join(' ')
}

function mobileMenuButtonClassName(activeOverflowItem: boolean): string {
  return [
    'site-mobile-menu-button',
    activeOverflowItem ? 'site-mobile-menu-button--active-overflow' : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export default App
