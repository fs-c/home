import { Button, Check, Slider } from '../ui/primitives'
import { labelDebug } from './MapEngine'
import { DEFAULT_MAP_SETTINGS, SETTING_GROUPS, type MapSettings } from './settings'

/** A bottom sheet for tweaking the look of the map; the map stays visible above it. */
export function MapSettingsPanel({
  settings, onChange, onClose,
}: {
  settings: MapSettings
  onChange: (s: MapSettings) => void
  onClose: () => void
}) {
  const set = <K extends keyof MapSettings>(key: K, value: MapSettings[K]) => onChange({ ...settings, [key]: value })
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex max-h-[48dvh] animate-sheet-in flex-col rounded-t-[28px] bg-white/95 shadow-[0_0_0_1px_rgba(0,0,0,0.05),0_-12px_40px_-12px_rgba(0,0,0,0.3)] backdrop-blur-xl min-[860px]:inset-x-auto min-[860px]:bottom-3 min-[860px]:right-3 min-[860px]:max-h-[calc(100dvh-1.5rem)] min-[860px]:w-80 min-[860px]:animate-pop-in min-[860px]:rounded-3xl">
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 py-3 pl-5 pr-3">
        <h2 className="mr-auto font-semibold tracking-tight">Map appearance</h2>
        <Button variant="ghost" onClick={() => onChange(DEFAULT_MAP_SETTINGS)}>Reset</Button>
        <Button variant="primary" onClick={onClose}>Done</Button>
      </div>
      <div className="space-y-5 overflow-y-auto overscroll-contain px-5 pb-safe pt-1">
        {SETTING_GROUPS.map((g) => (
          <section key={g.title} className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400">{g.title}</h3>
            {g.bools?.map((b) => (
              <Check key={b.key} label={b.label} checked={settings[b.key] as boolean} onChange={(v) => set(b.key, v as never)} />
            ))}
            {g.numbers?.map((n) => (
              <Slider
                key={n.key} label={n.label} min={n.min} max={n.max} step={n.step}
                value={settings[n.key] as number}
                onChange={(v) => set(n.key, v as never)}
                format={(v) => `${v}${n.unit ?? ''}`}
              />
            ))}
          </section>
        ))}
        {/* for handing a look, or a label layout that went wrong, to someone else */}
        <div className="flex flex-wrap gap-1.5">
          <Button onClick={() => navigator.clipboard?.writeText(JSON.stringify(settings, null, 2))}>Copy as JSON</Button>
          {settings.debugLabels && (
            <Button onClick={() => navigator.clipboard?.writeText(labelDebug.snapshot)}>Copy label layout</Button>
          )}
        </div>
      </div>
    </div>
  )
}
