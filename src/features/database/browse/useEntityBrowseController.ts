import {useCallback, useEffect, useLayoutEffect, useRef} from 'react'

import {NavigationType, type NavigateFunction} from 'react-router'

import {buildDatabaseEntityBrowsePath, type DatabaseEntityId} from '@/domain/database-entity-paths'
import {sanitizeDatabaseEntitySearch} from '@/domain/database-entity-search'
import {
  createDatabaseDetailFromBrowseState,
  getDatabaseDetailHistoryDepth,
  type DatabaseDetailBrowseOrigin,
} from '@/features/database/detail/database-detail-history'

import {
  preloadDatabaseDetail,
  preloadDatabaseDetailShell,
  type DatabaseDetailKind,
} from './databaseDetailPreload'

interface UseEntityBrowseControllerOptions {
  activeEntity: DatabaseEntityId
  browseOrigin: DatabaseDetailBrowseOrigin | null
  isDetailOpen: boolean
  locationHash?: string
  locationKey: string
  locationNavigationType: NavigationType
  locationPathname: string
  locationSearch: string
  locationState: unknown
  navigate: NavigateFunction
  routeEntity: DatabaseEntityId
}

type ActiveEntitySearchControlOptions = Omit<
  UseEntityBrowseControllerOptions,
  'locationKey' | 'locationNavigationType'
>

const DETAIL_HISTORY_CLOSE_FALLBACK_MS = 500

export interface EntitySearchActions {
  appendSearchCharacter: (character: string) => void
  clearQuery: () => void
  removeSearchCharacter: () => void
}

function useActiveEntitySearchControls({
  activeEntity,
  browseOrigin,
  isDetailOpen,
  locationHash,
  locationPathname,
  locationSearch,
  locationState,
  navigate,
  routeEntity,
}: ActiveEntitySearchControlOptions) {
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const activeSearch = sanitizeDatabaseEntitySearch(
    activeEntity,
    browseOrigin?.search ?? locationSearch,
  )
  const detailSearch = sanitizeDatabaseEntitySearch(routeEntity, locationSearch, {
    includeDetailState: isDetailOpen,
  })
  const browsePath = browseOrigin?.pathname ?? buildDatabaseEntityBrowsePath(activeEntity)

  useEffect(() => {
    if (locationSearch === detailSearch) {
      return
    }

    void navigate(
      {
        hash: locationHash,
        pathname: locationPathname,
        search: detailSearch,
      },
      {replace: true, state: locationState},
    )
  }, [detailSearch, locationHash, locationPathname, locationSearch, locationState, navigate])

  return {
    activeSearch,
    browsePath,
    detailSearch,
    searchInputRef,
  }
}

export function useEntityBrowseController({
  activeEntity,
  browseOrigin,
  isDetailOpen,
  locationHash,
  locationKey,
  locationNavigationType,
  locationPathname,
  locationSearch,
  locationState,
  navigate,
  routeEntity,
}: UseEntityBrowseControllerOptions) {
  const {activeSearch, browsePath, detailSearch, searchInputRef} = useActiveEntitySearchControls({
    activeEntity,
    browseOrigin,
    isDetailOpen,
    locationHash,
    locationPathname,
    locationSearch,
    locationState,
    navigate,
    routeEntity,
  })
  const openDetail = useCallback(
    (pathname: string) => {
      void navigate(
        {pathname, search: activeSearch},
        {
          state: createDatabaseDetailFromBrowseState(locationState, {
            entity: activeEntity,
            pathname: browsePath,
            search: activeSearch,
          }),
        },
      )
    },
    [activeEntity, activeSearch, browsePath, locationState, navigate],
  )
  const preloadDetail = useCallback((kind: DatabaseDetailKind, id: string) => {
    preloadDatabaseDetail(kind, id)
  }, [])
  const warmDetailShell = useCallback((kind: DatabaseDetailKind) => {
    preloadDatabaseDetailShell(kind)
  }, [])

  const pendingDeepLinkClose = useRef<{
    fromKey: string
    target: {pathname: string; search: string}
  } | null>(null)
  const historyCloseFallback = useRef<number | null>(null)
  useLayoutEffect(
    () => () => {
      if (historyCloseFallback.current === null) return
      window.clearTimeout(historyCloseFallback.current)
      historyCloseFallback.current = null
    },
    [locationKey],
  )

  useEffect(() => {
    const pending = pendingDeepLinkClose.current
    if (!pending || pending.fromKey === locationKey) return
    pendingDeepLinkClose.current = null
    if (
      locationNavigationType === NavigationType.Pop &&
      isDetailOpen &&
      !getDatabaseDetailHistoryDepth(locationState)
    ) {
      void navigate(pending.target, {replace: true})
    }
  }, [isDetailOpen, locationKey, locationNavigationType, locationState, navigate])

  const closeDetail = useCallback(() => {
    const target = {
      pathname: browsePath,
      search: sanitizeDatabaseEntitySearch(activeEntity, activeSearch),
    }
    const depth = getDatabaseDetailHistoryDepth(locationState)
    if (depth) {
      if (historyCloseFallback.current !== null) return
      if (!browseOrigin) {
        pendingDeepLinkClose.current = {fromKey: locationKey, target}
      }
      // Out-of-range history traversal can do nothing without reporting a failure.
      historyCloseFallback.current = window.setTimeout(() => {
        historyCloseFallback.current = null
        pendingDeepLinkClose.current = null
        void navigate(target, {replace: true})
      }, DETAIL_HISTORY_CLOSE_FALLBACK_MS)
      void navigate(-depth)
      return
    }

    void navigate(target, {replace: true})
  }, [activeEntity, activeSearch, browseOrigin, browsePath, locationKey, locationState, navigate])

  return {
    activeEntity,
    activeSearch,
    browsePath,
    detailSearch,
    isDetailOpen,
    searchInputRef,
    openDetail,
    preloadDetail,
    warmDetailShell,
    closeDetail,
  }
}

export type EntityBrowseController = ReturnType<typeof useEntityBrowseController>
