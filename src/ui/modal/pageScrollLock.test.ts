import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {acquirePageScrollLock, releasePageScrollLock} from './pageScrollLock'

const originalScrollX = Object.getOwnPropertyDescriptor(window, 'scrollX')
const originalScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY')
let root: HTMLDivElement

beforeEach(() => {
  root = document.createElement('div')
  root.id = 'root'
  document.body.appendChild(root)
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({matches: false})),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  root.remove()
  restoreProperty('scrollX', originalScrollX)
  restoreProperty('scrollY', originalScrollY)
  document.documentElement.style.overflow = ''
  document.documentElement.style.scrollbarGutter = ''
  vi.restoreAllMocks()
})

describe('pageScrollLock', () => {
  it('holds the captured page position through delayed dialog open and close adjustments', () => {
    let scrollX = 12
    let scrollY = 900
    const animationFrames: FrameRequestCallback[] = []

    Object.defineProperty(window, 'scrollX', {
      configurable: true,
      get: () => scrollX,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => scrollY,
    })
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation((x, y) => {
      scrollX = x
      scrollY = y
    })
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      animationFrames.push(callback)
      return animationFrames.length
    })

    const lockToken = acquirePageScrollLock()
    expect(root.hasAttribute('data-page-scroll-frozen')).toBe(false)

    scrollY = 902
    window.dispatchEvent(new Event('scroll'))

    expect(scrollTo).toHaveBeenLastCalledWith(12, 900)
    expect(scrollY).toBe(900)

    releasePageScrollLock(lockToken)
    expect(animationFrames).toHaveLength(1)

    animationFrames.shift()?.(0)
    scrollY = 904
    expect(animationFrames).toHaveLength(1)

    animationFrames.shift()?.(16)

    expect(scrollTo).toHaveBeenLastCalledWith(12, 900)
    expect(scrollY).toBe(900)
  })

  it.each([true, false])(
    'keeps the touch backdrop frozen until the last release (close nested first: %s)',
    (nestedFirst) => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn(() => ({matches: true})),
      )
      vi.stubGlobal('scrollX', 12)
      vi.stubGlobal('scrollY', 320)
      vi.stubGlobal('requestAnimationFrame', vi.fn())
      const scrollWindow = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
      const scrollRoot = vi.fn(() => {
        vi.stubGlobal('scrollX', 0)
        vi.stubGlobal('scrollY', 0)
      })
      Object.defineProperty(root, 'scrollTo', {value: scrollRoot})

      const first = acquirePageScrollLock()
      const frozenOnOpen = root.hasAttribute('data-page-scroll-frozen')
      const nested = acquirePageScrollLock()
      window.dispatchEvent(new Event('scroll'))
      releasePageScrollLock(nestedFirst ? nested : first)
      const frozenBetweenReleases = root.hasAttribute('data-page-scroll-frozen')
      const restoresBeforeLastRelease = scrollWindow.mock.calls.length
      releasePageScrollLock(nestedFirst ? first : nested)

      expect(frozenOnOpen).toBe(true)
      expect(frozenBetweenReleases).toBe(true)
      expect(restoresBeforeLastRelease).toBe(0)
      expect(scrollRoot).toHaveBeenCalledExactlyOnceWith({left: 12, top: 320})
      expect(root.hasAttribute('data-page-scroll-frozen')).toBe(false)
      expect(scrollWindow).toHaveBeenCalledExactlyOnceWith(12, 320)
    },
  )
})

function restoreProperty(
  propertyName: 'scrollX' | 'scrollY',
  descriptor: PropertyDescriptor | undefined,
) {
  if (descriptor) {
    Object.defineProperty(window, propertyName, descriptor)
    return
  }

  Reflect.deleteProperty(window, propertyName)
}
