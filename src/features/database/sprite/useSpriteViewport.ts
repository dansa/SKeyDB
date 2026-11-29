import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from 'react'

import type {SpriteView} from './sprite-rig'

const FITTED_VIEW: SpriteView = {zoom: 1, x: 0, y: 0}
export const MIN_SPRITE_ZOOM = 0.5
export const MAX_SPRITE_ZOOM = 8

interface Point {
  x: number
  y: number
}

interface TouchGesture extends Point {
  ids: string
  distance: number
}

function isStageSurface(target: EventTarget | null, stage: HTMLElement): boolean {
  return target instanceof Element && stage.contains(target) && !target.closest('button, details')
}

function touchGesture(event: TouchEvent, stage: HTMLElement): TouchGesture | undefined {
  const touches = Array.from(event.touches).filter((touch) => isStageSurface(touch.target, stage))
  const first = touches.at(0)
  if (!first) return undefined
  const second = touches.at(1)
  if (!second) {
    return {ids: String(first.identifier), x: first.clientX, y: first.clientY, distance: 0}
  }
  return {
    ids: [first.identifier, second.identifier].sort((a, b) => a - b).join(','),
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
    distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
  }
}

function clampZoom(zoom: number): number {
  return Math.min(MAX_SPRITE_ZOOM, Math.max(MIN_SPRITE_ZOOM, zoom))
}

function transformView(view: SpriteView, multiplier: number, from: Point, to: Point): SpriteView {
  const zoom = clampZoom(view.zoom * multiplier)
  const ratio = zoom / view.zoom
  return {
    zoom,
    x: to.x - (from.x - view.x) * ratio,
    y: to.y - (from.y - view.y) * ratio,
  }
}

export function useSpriteViewport(ready: boolean) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mouseDrag = useRef<(Point & {pointerId: number}) | undefined>(undefined)
  const touchDrag = useRef<TouchGesture>(undefined)
  const [view, setView] = useState(FITTED_VIEW)
  const [isMoveMode, setIsMoveMode] = useState(false)
  const canPanWithTouch = isMoveMode || view.zoom > 1

  function setZoom(multiplier: number) {
    setView((previous) => ({...previous, zoom: clampZoom(previous.zoom * multiplier)}))
  }

  function fit() {
    setIsMoveMode(false)
    setView(FITTED_VIEW)
  }

  function toggleMoveMode() {
    setIsMoveMode((previous) => !previous)
  }

  function panBy(x: number, y: number) {
    setView((previous) => ({...previous, x: previous.x + x, y: previous.y + y}))
  }

  function fitOnDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if (ready && isStageSurface(event.target, event.currentTarget)) fit()
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (
      !ready ||
      event.pointerType === 'touch' ||
      event.button !== 0 ||
      !event.isPrimary ||
      !isStageSurface(event.target, event.currentTarget)
    ) {
      return
    }
    mouseDrag.current = {pointerId: event.pointerId, x: event.clientX, y: event.clientY}
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    const previous = mouseDrag.current
    if (previous?.pointerId !== event.pointerId) return
    const next = {pointerId: event.pointerId, x: event.clientX, y: event.clientY}
    mouseDrag.current = next
    panBy(next.x - previous.x, next.y - previous.y)
  }

  function endPan(event: PointerEvent<HTMLDivElement>) {
    if (mouseDrag.current?.pointerId === event.pointerId) mouseDrag.current = undefined
  }

  const zoomWithWheel = useEffectEvent((event: WheelEvent, stage: HTMLDivElement) => {
    if (!ready || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (!isStageSurface(event.target, stage)) return
    // In the stacked layout the wheel scrolls the tab until the stage is clicked or focused.
    const engaged = document.activeElement === stage
    if (
      !engaged &&
      getComputedStyle(stage).getPropertyValue('--sprite-wheel-zoom').trim() !== 'enabled'
    ) {
      return
    }
    const deltaMode = event.deltaMode
    const deltaY = event.deltaY
    if (deltaY === 0 || Math.abs(event.deltaX) > Math.abs(deltaY)) return
    if (deltaY < 0 ? view.zoom >= MAX_SPRITE_ZOOM : view.zoom <= MIN_SPRITE_ZOOM) return

    event.preventDefault()
    const bounds = canvasRef.current?.getBoundingClientRect() ?? stage.getBoundingClientRect()
    const deltaUnit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1
    const delta = deltaY * (deltaMode === WheelEvent.DOM_DELTA_PAGE ? bounds.height : deltaUnit)
    const cursor = {
      x: event.clientX - bounds.left - bounds.width / 2,
      y: event.clientY - bounds.top - bounds.height / 2,
    }
    setView((previous) => transformView(previous, Math.exp(-delta * 0.0015), cursor, cursor))
  })

  const moveTouch = useEffectEvent((event: TouchEvent, stage: HTMLDivElement) => {
    const previous = touchDrag.current
    const next = touchGesture(event, stage)
    touchDrag.current = next
    if (!ready || !previous || !next || previous.ids !== next.ids || !event.cancelable) return

    const pinch = previous.distance > 0 && next.distance > 0
    if (!pinch && !canPanWithTouch) return
    event.preventDefault()
    const bounds = canvasRef.current?.getBoundingClientRect() ?? stage.getBoundingClientRect()
    const centerX = bounds.left + bounds.width / 2
    const centerY = bounds.top + bounds.height / 2
    const from = {x: previous.x - centerX, y: previous.y - centerY}
    const to = {x: next.x - centerX, y: next.y - centerY}
    const multiplier = pinch ? next.distance / previous.distance : 1
    setView((previousView) => transformView(previousView, multiplier, from, to))
  })

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return undefined

    const handleWheel = (event: WheelEvent) => {
      zoomWithWheel(event, stage)
    }
    const trackTouches = (event: TouchEvent) => {
      touchDrag.current = touchGesture(event, stage)
    }
    const handleTouchMove = (event: TouchEvent) => {
      moveTouch(event, stage)
    }

    // One finger scrolls at Fit outside Move mode. Two fingers control the sprite viewport.
    stage.addEventListener('wheel', handleWheel, {passive: false})
    stage.addEventListener('touchstart', trackTouches, {passive: true})
    stage.addEventListener('touchend', trackTouches, {passive: true})
    stage.addEventListener('touchcancel', trackTouches, {passive: true})
    stage.addEventListener('touchmove', handleTouchMove, {passive: false})
    return () => {
      stage.removeEventListener('wheel', handleWheel)
      stage.removeEventListener('touchstart', trackTouches)
      stage.removeEventListener('touchend', trackTouches)
      stage.removeEventListener('touchcancel', trackTouches)
      stage.removeEventListener('touchmove', handleTouchMove)
    }
  }, [])

  return {
    canvasRef,
    canPanWithTouch,
    endPan,
    fit,
    fitOnDoubleClick,
    isMoveMode,
    pan,
    panBy,
    setZoom,
    stageRef,
    startPan,
    toggleMoveMode,
    view,
  }
}
