import {useId, useState, type ReactNode} from 'react'

export function DatabaseAdvancedFilters({
  activeCount,
  children,
}: {
  activeCount: number
  children: ReactNode
}) {
  const [open, setOpen] = useState(activeCount > 0)
  const contentId = useId()

  return (
    <div className='border-t border-slate-800/70 pt-2.5'>
      <button
        aria-controls={open ? contentId : undefined}
        aria-expanded={open}
        className={`flex min-h-9 w-full items-center justify-between gap-3 rounded-[2px] border px-2.5 py-2 text-left text-[11px] transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:border-amber-200/70 focus-visible:ring-2 focus-visible:ring-amber-200/30 focus-visible:outline-none ${
          open || activeCount > 0
            ? 'border-amber-300/38 bg-slate-950/62 text-amber-50'
            : 'border-slate-700/70 bg-[linear-gradient(180deg,rgba(15,23,42,0.72),rgba(10,15,28,0.58))] text-slate-300 hover:border-slate-500/70 hover:bg-slate-900/70'
        }`}
        onClick={() => {
          setOpen((current) => !current)
        }}
        type='button'
      >
        <span className='tracking-[0.16em] text-slate-400 uppercase'>Advanced filters</span>
        <span className='flex items-center gap-2'>
          {activeCount > 0 ? (
            <span className='rounded-[2px] border border-amber-300/30 bg-amber-300/10 px-1.5 py-0.5 text-amber-100'>
              {activeCount} active
            </span>
          ) : null}
          <span aria-hidden='true' className={open ? 'text-amber-200' : 'text-slate-500'}>
            {open ? '-' : '+'}
          </span>
        </span>
      </button>

      {open ? (
        <div
          className='space-y-2.5 border-x border-b border-slate-800/70 bg-slate-950/20 px-2.5 py-2.5 sm:px-3'
          id={contentId}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}
