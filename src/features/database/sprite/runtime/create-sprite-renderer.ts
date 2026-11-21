import {Skeleton} from '@esotericsoftware/spine-core'
import {
  AssetManager,
  ManagedWebGLRenderingContext,
  ResizeMode,
  SceneRenderer,
} from '@esotericsoftware/spine-webgl'

import type {SpriteModelSource} from '../sprite-assets'
import {
  getSpriteClipDuration,
  type SpriteEffectsStatus,
  type SpritePlayback,
  type SpriteRenderer,
  type SpriteScene,
} from '../sprite-rig'
import {
  getCameraOffset,
  includeVisibleBounds,
  loadExtraRigs,
  poseBody,
  poseExtra,
  queueRig,
  readSkeleton,
  sequenceMainClip,
  type ExtraRig,
} from './spine-scene'
import {createOutput, getWebmMime, recordWebm, snapshotPng} from './sprite-export'

interface SpriteRendererEvents {
  onPlayback: (state: SpritePlayback) => void
  onEffectsStatus: (status: SpriteEffectsStatus) => void
  onError: () => void
}

const noExtras: readonly ExtraRig[] = []

export function createSpriteRenderer(
  canvas: HTMLCanvasElement,
  {base, model}: SpriteModelSource,
  events: SpriteRendererEvents,
): SpriteRenderer {
  const canvasContext =
    canvas.getContext('webgl2', {alpha: true}) ?? canvas.getContext('webgl', {alpha: true})
  if (!canvasContext) throw new Error('WebGL is unavailable')
  const context = new ManagedWebGLRenderingContext(canvasContext)
  const {gl} = context
  const renderer = new SceneRenderer(canvas, context)
  const assets = new AssetManager(context)
  const extraAssets = new Map<string, ReturnType<typeof loadExtraRigs>>()
  const settledExtras = new Map<string, Awaited<ReturnType<typeof loadExtraRigs>>>()
  const boundsCache = new Map<string, ReturnType<typeof measure>>()
  const mime = getWebmMime()
  let capture: AbortController | undefined
  let disposed = false
  let failed = false
  let body: Skeleton | undefined
  let fitBody: Skeleton | undefined
  let scene: SpriteScene | undefined
  let fit: ReturnType<typeof measure> | undefined
  let frame = 0
  let lastFrameTime: number | undefined
  let lastReported = 0
  let time = 0
  let speed = 1
  let isPlaying = !window.matchMedia('(prefers-reduced-motion: reduce)').matches

  function report() {
    if (!scene) return
    events.onPlayback({
      time,
      duration: getSpriteClipDuration(scene.clip, scene.options),
      isPlaying,
      speed,
    })
  }

  function fail() {
    failed = true
    cancelAnimationFrame(frame)
    frame = 0
    capture?.abort()
    events.onError()
  }

  function getSceneData(scene: SpriteScene) {
    const name = scene.clip.name
    const animation = body?.data.findAnimation(name)
    if (!animation) throw new Error('Animation is unavailable')
    const recipe = model.sequences[name]
    const sequence = scene.options.sequence ? recipe : undefined
    const composition = scene.options.effects ? model.effects[name] : undefined
    const extras = composition ? (settledExtras.get(name)?.rigs ?? noExtras) : noExtras
    const battleSlot = scene.battleSlot ?? composition?.defaultBattleSlot ?? '1'
    return {
      animation,
      recipe,
      sequence,
      composition,
      extras,
      battleSlot,
      battleCamera: scene.options.camera && recipe?.cameraTranslation !== undefined,
      travel: Boolean(sequence?.travelSupported && scene.options.travel),
    }
  }

  function pose(
    data: ReturnType<typeof getSceneData>,
    skeleton: Skeleton,
    at: number,
    forBounds: boolean,
  ) {
    poseBody(skeleton, data.animation, at, data.sequence, {
      travel: data.travel,
      includePosition: !forBounds || !data.battleCamera,
    })
    const effectTime = data.sequence
      ? at - sequenceMainClip(data.sequence).start
      : (at - (data.composition?.bodyClipIn ?? 0)) / (data.composition?.bodyClipSpeed ?? 1)
    const visibleExtras = data.extras.filter((layer) =>
      poseExtra(layer, effectTime, data.battleSlot),
    )
    return {...data, visibleExtras}
  }

  function measure(scene: SpriteScene) {
    if (!fitBody) throw new Error('The sprite is unavailable')
    const bounds = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity}
    const vertices: number[] = []
    const duration = getSpriteClipDuration(scene.clip, scene.options)
    const step = Math.max(1 / 60, duration / 1200)
    const samples = Math.max(1, Math.min(1200, Math.ceil(duration * 60)))
    const character = scene.framing === 'character'
    const data = getSceneData(scene)
    for (let i = 0; i <= samples; i++) {
      const sampleTime = Math.min(Math.max(0, duration - 0.000001), i * step)
      if (character) {
        poseBody(fitBody, data.animation, sampleTime, data.sequence)
        includeVisibleBounds(bounds, fitBody, vertices, fitBody.x, fitBody.y)
      } else {
        const {visibleExtras} = pose(data, fitBody, sampleTime, true)
        includeVisibleBounds(bounds, fitBody, vertices)
        for (const layer of visibleExtras) includeVisibleBounds(bounds, layer.skeleton, vertices)
      }
    }

    if (!Object.values(bounds).every(Number.isFinite)) {
      fitBody.setToSetupPose()
      fitBody.x = 0
      fitBody.y = 0
      fitBody.updateWorldTransform()
      includeVisibleBounds(bounds, fitBody, vertices)
    }
    if (!Object.values(bounds).every(Number.isFinite)) {
      return {minX: -1000, minY: -1000, maxX: 1000, maxY: 1000}
    }
    return bounds
  }

  function fitScene() {
    if (!scene) return
    const data = getSceneData(scene)
    const key = JSON.stringify(
      scene.framing === 'character'
        ? [scene.clip.name, scene.framing, !!data.sequence]
        : [
            scene.clip.name,
            scene.framing,
            !!data.sequence,
            !!data.extras.length,
            data.battleSlot,
            data.travel,
            data.battleCamera,
          ],
    )
    fit = boundsCache.get(key) ?? measure(scene)
    boundsCache.set(key, fit)
  }

  function draw(at: number) {
    if (!body || !scene || !fit || !canvas.clientWidth || !canvas.clientHeight) return
    renderer.resize(ResizeMode.Expand)
    const {recipe, sequence, battleCamera, visibleExtras} = pose(
      getSceneData(scene),
      body,
      at,
      false,
    )
    const view = scene.view
    const bounds = fit
    const camera = renderer.camera
    const width = Math.max(1, bounds.maxX - bounds.minX)
    const height = Math.max(1, bounds.maxY - bounds.minY)
    const character = scene.framing === 'character'
    // The authored camera is relative to a fixed scene origin, independent of body travel.
    const followBody = character && !battleCamera
    const padding = battleCamera || (!character && sequence?.cameraTranslation) ? 1.5 : 1.12
    camera.zoom = (Math.max(width / canvas.width, height / canvas.height) * padding) / view.zoom
    let offset = {x: 0, y: 0}
    if (battleCamera && recipe) {
      const main = sequenceMainClip(recipe)
      offset = getCameraOffset(recipe, sequence ? at : (at - main.clipIn) / main.speed + main.start)
    }
    camera.position.x =
      (bounds.minX + bounds.maxX) / 2 +
      (followBody ? body.x : 0) +
      offset.x -
      view.x * (canvas.width / canvas.clientWidth) * camera.zoom
    camera.position.y =
      (bounds.minY + bounds.maxY) / 2 +
      (followBody ? body.y : 0) +
      offset.y +
      view.y * (canvas.height / canvas.clientHeight) * camera.zoom

    for (const slot of body.slots) {
      if (scene.hiddenSlots.has(slot.data.name)) slot.color.a = 0
    }
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    renderer.begin()
    renderer.drawSkeleton(body, false)
    for (const layer of visibleExtras) renderer.drawSkeleton(layer.skeleton, false)
    renderer.end()
  }

  function schedule() {
    if (!frame && !disposed && !failed) frame = requestAnimationFrame(renderFrame)
  }

  function renderFrame(now: number) {
    frame = 0
    if (!scene) return
    try {
      const duration = getSpriteClipDuration(scene.clip, scene.options)
      if (isPlaying && duration > 0 && lastFrameTime !== undefined) {
        time = (time + Math.min(0.1, (now - lastFrameTime) / 1000) * speed) % duration
      }
      lastFrameTime = now
      draw(time)
      if (now - lastReported >= 33 || !isPlaying) {
        lastReported = now
        report()
      }
      if (isPlaying) schedule()
    } catch {
      fail()
    }
  }

  function refreshEffects(name: string | undefined) {
    const composition = name ? model.effects[name] : undefined
    if (!name || !composition) {
      events.onEffectsStatus('idle')
      return
    }
    if (settledExtras.has(name)) {
      events.onEffectsStatus('ready')
      return
    }
    events.onEffectsStatus('loading')
    if (extraAssets.has(name)) return
    const work = loadExtraRigs(context, base, composition)
    extraAssets.set(name, work)
    void work
      .then((result) => {
        if (disposed) {
          result.dispose()
          return
        }
        settledExtras.set(name, result)
        if (scene?.clip.name === name && scene.options.effects) {
          fitScene()
          events.onEffectsStatus('ready')
          schedule()
        }
      })
      .catch(() => {
        extraAssets.delete(name)
        if (!disposed && scene?.clip.name === name && scene.options.effects) {
          events.onEffectsStatus('error')
        }
      })
  }

  const resize = new ResizeObserver(schedule)
  resize.observe(canvas)
  canvas.addEventListener('webglcontextlost', fail)
  queueRig(assets, base, model)
  const ready = assets.loadAll().then(() => {
    if (disposed) throw new DOMException('Renderer closed', 'AbortError')
    const data = readSkeleton(assets, base, model)
    body = new Skeleton(data)
    fitBody = new Skeleton(data)
    const clips = data.animations.map((animation) => {
      const recipe = model.sequences[animation.name]
      const composition = model.effects[animation.name]
      return {
        name: animation.name,
        duration: animation.duration,
        hasEffects: Boolean(composition),
        hasCamera: Boolean(recipe?.cameraTranslation),
        sequence:
          recipe && (recipe.clips.length > 1 || recipe.positionTrack)
            ? {duration: recipe.duration, travelSupported: recipe.travelSupported}
            : undefined,
        battleSlots: composition?.battleSlots
          ? Object.entries(composition.battleSlots).map(([id, slot]) => ({id, label: slot.label}))
          : undefined,
      }
    })
    const preferred = model.initialAnimation
      ? clips.find(({name}) => name === model.initialAnimation)
      : undefined
    const defaultClip = preferred ?? clips.find(({name}) => /^idle/i.test(name)) ?? clips.at(0)
    if (!defaultClip) throw new Error('No animations in this rig')
    return {clips, slots: data.slots.map(({name}) => name), initialAnimation: defaultClip.name}
  })

  function initialiseExport(options: Parameters<SpriteRenderer['snapshot']>[0]) {
    if (disposed || failed || !scene || !fit) throw new Error('The sprite is unavailable')
    if (scene.options.effects && scene.clip.hasEffects && !settledExtras.has(scene.clip.name)) {
      throw new Error('Skill effects are unavailable for export')
    }
    draw(time)
    return createOutput(canvas, options)
  }

  return {
    ready,
    configure(next) {
      if (!body || disposed || failed) return
      const previous = scene
      scene = next
      const name = next.clip.name
      const changedClip = previous?.clip.name !== name
      const changedSequence = previous?.options.sequence !== next.options.sequence
      const changedEffects = changedClip || previous.options.effects !== next.options.effects
      const changedBounds =
        changedClip ||
        changedSequence ||
        changedEffects ||
        previous.framing !== next.framing ||
        previous.options.camera !== next.options.camera ||
        previous.options.travel !== next.options.travel ||
        previous.battleSlot !== next.battleSlot
      const sequence = model.sequences[name]
      if (changedClip) {
        time = 0
      } else if (changedSequence && sequence) {
        const main = sequenceMainClip(sequence)
        time = next.options.sequence
          ? (time - main.clipIn) / main.speed + main.start
          : (time - main.start) * main.speed + main.clipIn
        time = Math.max(0, Math.min(time, getSpriteClipDuration(next.clip, next.options)))
      }
      if (capture) capture.abort()
      try {
        if (changedBounds) fitScene()
        if (changedEffects) refreshEffects(next.options.effects ? name : undefined)
        report()
        schedule()
      } catch {
        fail()
      }
    },
    seek(next) {
      if (!scene) return
      isPlaying = false
      time = Math.max(0, Math.min(next, getSpriteClipDuration(scene.clip, scene.options)))
      report()
      schedule()
    },
    togglePlaying() {
      isPlaying = !isPlaying
      lastFrameTime = undefined
      report()
      schedule()
    },
    setSpeed(next) {
      speed = next
      report()
    },
    async snapshot(options) {
      const output = initialiseExport(options)
      output.copy()
      return snapshotPng(output.canvas)
    },
    async record(options, signal) {
      if (!mime || !scene || capture) throw new Error('WebM export is unavailable')
      signal.throwIfAborted()
      const output = initialiseExport(options)
      const {width, height} = canvas
      const duration = getSpriteClipDuration(scene.clip, scene.options)
      const recording = new AbortController()
      const cancelRecording = () => {
        recording.abort()
      }
      capture = recording
      signal.addEventListener('abort', cancelRecording, {once: true})
      try {
        return await recordWebm(
          output.canvas,
          mime,
          duration,
          (at) => {
            draw(at)
            if (canvas.width !== width || canvas.height !== height) {
              throw new DOMException('The viewport changed', 'AbortError')
            }
            output.copy()
            draw(time)
          },
          recording.signal,
        )
      } finally {
        signal.removeEventListener('abort', cancelRecording)
        capture = undefined
        schedule()
      }
    },
    canRecord: Boolean(mime),
    dispose() {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(frame)
      capture?.abort()
      resize.disconnect()
      canvas.removeEventListener('webglcontextlost', fail)
      for (const entry of settledExtras.values()) entry.dispose()
      renderer.dispose()
      void Promise.allSettled([ready, ...extraAssets.values()]).then(() => {
        assets.dispose()
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
