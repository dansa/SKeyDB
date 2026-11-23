import {
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'

import {createPortal} from 'react-dom'
import {FaXmark} from 'react-icons/fa6'

export function SpriteToolsSurface({
  active,
  children,
  drawerOpen,
  id,
  onDismiss,
  viewerRef,
}: {
  active: boolean
  children: ReactNode
  drawerOpen: boolean
  id: string
  onDismiss: () => void
  viewerRef: RefObject<HTMLDivElement | null>
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const drawerBodyRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const dismiss = useEffectEvent(onDismiss)
  const [host] = useState(() => {
    const element = document.createElement('div')
    element.className = 'sprite-tools-host'
    return element
  })

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const rail = railRef.current
    const drawerBody = drawerBodyRef.current
    if (!dialog || !rail || !drawerBody) return
    if (!drawerOpen) {
      rail.append(host)
      return
    }

    const trigger = document.activeElement
    // Moving the portal host preserves the current section and any running export.
    drawerBody.append(host)
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.open = true
    closeRef.current?.focus({preventScroll: true})

    const dismissOnBackdrop = (event: MouseEvent) => {
      if (event.target !== dialog) return
      const bounds = dialog.getBoundingClientRect()
      if (
        event.clientY < bounds.top ||
        event.clientX < bounds.left ||
        event.clientX > bounds.right
      ) {
        dismiss()
      }
    }

    const observer = new ResizeObserver(() => {
      if (getComputedStyle(rail).display !== 'none') dismiss()
    })
    if (viewerRef.current) observer.observe(viewerRef.current)
    dialog.addEventListener('click', dismissOnBackdrop)
    return () => {
      observer.disconnect()
      dialog.removeEventListener('click', dismissOnBackdrop)
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.open = false
      rail.append(host)
      if (trigger instanceof HTMLElement) trigger.focus({preventScroll: true})
      if (document.activeElement !== trigger) {
        rail
          .querySelector<HTMLButtonElement>('.sprite-tools-sections [aria-pressed="true"]')
          ?.focus({preventScroll: true})
      }
    }
  }, [drawerOpen, host, viewerRef])

  return (
    <>
      <div className='sprite-tools-inline' data-active={active || undefined} ref={railRef} />
      <dialog
        aria-label='Sprite tools'
        aria-modal='true'
        className='sprite-tools-drawer'
        id={id}
        onCancel={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onDismiss()
        }}
        onKeyDown={(event) => {
          // Keep the parent modal’s keyboard shortcuts from handling drawer input.
          if (drawerOpen) event.stopPropagation()
        }}
        ref={dialogRef}
      >
        <header className='sprite-tools-drawer-header'>
          <h2>Sprite tools</h2>
          <button
            aria-label='Close sprite tools'
            className='ui-compact-control sprite-tools-drawer-close'
            onClick={onDismiss}
            ref={closeRef}
            type='button'
          >
            <FaXmark aria-hidden='true' />
          </button>
        </header>
        <div className='sprite-tools-drawer-body' ref={drawerBodyRef} />
        {createPortal(children, host)}
      </dialog>
    </>
  )
}
