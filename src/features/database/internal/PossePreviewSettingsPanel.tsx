import {
  MAX_POSSE_PREVIEW_REALM_MASTERY,
  PURE_PRIMORDIA_MASTERY_BONUS,
  type PossePreviewSettings,
} from '@/domain/posse-preview'
import {BufferedLevelInput} from '@/ui/modal/BufferedLevelInput'

export function PossePreviewSettingsPanel({
  settings,
  onChange,
}: {
  settings: PossePreviewSettings
  onChange: (settings: Partial<PossePreviewSettings>) => void
}) {
  return (
    <fieldset className='space-y-2 border-t border-slate-700/55 pt-2.5'>
      <legend className='sr-only'>Posse preview</legend>
      <div aria-hidden className='text-[10px] tracking-[0.16em] text-slate-400 uppercase'>
        Posse preview
      </div>
      <div className='flex flex-wrap gap-x-5 gap-y-1'>
        <label className='flex min-h-8 items-center gap-2 text-xs text-slate-200'>
          <input
            className='size-3.5 accent-amber-200'
            checked={settings.primordiaChaos}
            onChange={(event) => {
              onChange({primordiaChaos: event.currentTarget.checked})
            }}
            type='checkbox'
          />
          Primordia: Chaos
        </label>
        <label className='flex min-h-8 items-center gap-2 text-xs text-slate-200'>
          <input
            className='size-3.5 accent-amber-200'
            checked={settings.pureRealm}
            onChange={(event) => {
              onChange({pureRealm: event.currentTarget.checked})
            }}
            type='checkbox'
          />
          Pure realm
        </label>
      </div>
      <label className='flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1'>
        <span className='text-xs text-slate-200'>
          <span className='block'>Realm Mastery</span>
          {settings.primordiaChaos && settings.pureRealm ? (
            <span className='block text-[11px] text-slate-400'>
              +{PURE_PRIMORDIA_MASTERY_BONUS} Pure Chaos
            </span>
          ) : null}
        </span>
        <BufferedLevelInput
          ariaLabel='Realm Mastery'
          className='min-h-8 w-24 border border-slate-600/45 bg-slate-950/70 px-2 py-1 text-right text-xs text-amber-100 outline-none focus:border-amber-200/60'
          max={MAX_POSSE_PREVIEW_REALM_MASTERY}
          min={0}
          onCommit={(realmMastery) => {
            onChange({realmMastery})
          }}
          value={settings.realmMastery}
        />
      </label>
    </fieldset>
  )
}
