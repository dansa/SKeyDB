import {act, renderHook} from '@testing-library/react'
import {NavigationType, type NavigateFunction, type NavigateOptions, type To} from 'react-router'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {
  advanceDatabaseDetailHistory,
  createDatabaseDetailFromBrowseState,
  type DatabaseDetailBrowseOrigin,
} from '../detail/database-detail-history'
import {useEntityBrowseController} from './useEntityBrowseController'

const {preloadDatabaseDetail, preloadDatabaseDetailShell} = vi.hoisted(() => ({
  preloadDatabaseDetail: vi.fn(),
  preloadDatabaseDetailShell: vi.fn(),
}))

vi.mock('./databaseDetailPreload', () => ({
  preloadDatabaseDetail,
  preloadDatabaseDetailShell,
}))

beforeEach(() => {
  preloadDatabaseDetail.mockClear()
  preloadDatabaseDetailShell.mockClear()
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useEntityBrowseController detail loading', () => {
  it('keeps untouched browse idle and preloads only on interaction intent', () => {
    const navigate = vi.fn() as unknown as NavigateFunction
    const {result, unmount} = renderHook(() =>
      useEntityBrowseController({
        activeEntity: 'wheels',
        browseOrigin: null,
        isDetailOpen: false,
        locationKey: 'browse-1',
        locationNavigationType: NavigationType.Pop,
        locationPathname: '/database/wheels',
        locationSearch: '',
        locationState: null,
        navigate,
        routeEntity: 'wheels',
      }),
    )

    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(preloadDatabaseDetail).not.toHaveBeenCalled()

    act(() => {
      result.current.preloadDetail('wheel', 'wheel-test')
    })
    expect(preloadDatabaseDetail).toHaveBeenCalledWith('wheel', 'wheel-test')

    act(() => {
      result.current.warmDetailShell('wheel')
    })
    expect(preloadDatabaseDetailShell).toHaveBeenCalledWith('wheel')

    unmount()
  })
})

describe('useEntityBrowseController detail dismissal', () => {
  const browseOrigin = {
    entity: 'relics',
    pathname: '/database/relics',
    search: '?category=EVENT',
  } satisfies DatabaseDetailBrowseOrigin
  const locationPathname = '/database/relics/sheriff-badge'
  const locationSearch = '?category=EVENT&variant=relic-variant-0582'

  function renderDetail(origin: DatabaseDetailBrowseOrigin | null) {
    const navigate = vi.fn<(target: To | number, options?: NavigateOptions) => void>()
    const state = origin ? createDatabaseDetailFromBrowseState(null, origin) : null
    const locationState = advanceDatabaseDetailHistory(state, locationPathname)
    const hook = renderHook(
      ({
        locationKey,
        locationNavigationType,
        locationState,
      }: {
        locationKey: string
        locationNavigationType: NavigationType
        locationState: unknown
      }) =>
        useEntityBrowseController({
          activeEntity: 'relics',
          browseOrigin: origin,
          isDetailOpen: true,
          locationKey,
          locationNavigationType,
          locationPathname,
          locationSearch,
          locationState,
          navigate,
          routeEntity: 'relics',
        }),
      {
        initialProps: {
          locationKey: 'entry-1',
          locationNavigationType: NavigationType.Push,
          locationState,
        },
      },
    )
    return {...hook, locationState, navigate}
  }

  it.each([
    {label: 'browse-opened', origin: browseOrigin, depth: 2},
    {label: 'navigated deep link', origin: null, depth: 1},
  ])('returns a $label detail to browse if history does not move', ({origin, depth}) => {
    const {result, navigate} = renderDetail(origin)
    act(() => {
      result.current.closeDetail()
      result.current.closeDetail()
    })
    expect(navigate).toHaveBeenCalledWith(-depth)

    act(() => {
      vi.runOnlyPendingTimers()
    })
    expect(navigate.mock.calls).toEqual([
      [-depth],
      [{pathname: browseOrigin.pathname, search: browseOrigin.search}, {replace: true}],
    ])
  })

  it('cancels the fallback when the router commits a different history entry', () => {
    const {result, locationState, navigate, rerender} = renderDetail(browseOrigin)
    act(() => {
      result.current.closeDetail()
    })
    rerender({locationKey: 'entry-2', locationNavigationType: NavigationType.Push, locationState})
    act(() => {
      vi.runOnlyPendingTimers()
    })
    expect(navigate.mock.calls).toEqual([[-2]])
  })

  it('does not redirect a later Back after a different navigation interrupts a deep-link close', () => {
    const {result, locationState, navigate, rerender} = renderDetail(null)
    act(() => {
      result.current.closeDetail()
    })
    rerender({locationKey: 'entry-2', locationNavigationType: NavigationType.Push, locationState})
    act(() => {
      vi.runOnlyPendingTimers()
    })
    rerender({
      locationKey: 'entry-3',
      locationNavigationType: NavigationType.Pop,
      locationState: null,
    })
    expect(navigate.mock.calls).toEqual([[-1]])
  })
})
