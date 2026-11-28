import { useRef, useState, type Ref } from 'react'
import type { Place, Target } from '../model/doc'
import type { HomeDoc } from '../model/types'
import { ArrowUpIcon, CloseIcon, PlusIcon } from '../ui/icons'
import { LocationPicker, PlaceChip } from './places'

/** Quick capture, always within reach at the bottom: type, Enter, type the next one. */
export function Composer({
  doc, place, onTarget, onPickOnMap, onAdd, inputRef,
}: {
  doc: HomeDoc
  /** Where the next to-do goes. */
  place: Place
  onTarget: (target: Target) => void
  onPickOnMap?: () => void
  onAdd: (text: string) => void
  inputRef?: Ref<HTMLInputElement>
}) {
  const [text, setText] = useState('')
  const [picking, setPicking] = useState(false)
  const placeRef = useRef<HTMLButtonElement>(null)
  const placed = !!(place.pin || place.room)
  const hasPlaces = doc.floors.some((f) => f.rooms.length)

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        onAdd(text.trim())
        setText('')
      }}
      // what scrolls underneath fades out towards the bar rather than being cut off by it
      className="relative z-10 shrink-0 bg-white px-3 pb-safe pt-1.5 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-5 before:bg-linear-to-t before:from-white"
    >
      <div className="flex h-11 items-center rounded-[22px] bg-stone-100 pl-3 pr-1 transition-[background-color,box-shadow] duration-200 focus-within:bg-white focus-within:shadow-[0_0_0_1px_var(--color-stone-300),0_2px_10px_rgba(0,0,0,0.08)]">
        <PlusIcon className="h-[18px] w-[18px] text-stone-400" />
        <input
          ref={inputRef} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={place.pin ? 'New to-do at the pin' : place.room ? `New to-do in ${place.room.name}` : 'New to-do'}
          aria-label="New to-do" enterKeyHint="send" autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-base text-stone-900 placeholder:text-stone-400 focus:outline-none sm:text-[15px]"
        />
        {hasPlaces && (
          <span className={`flex h-8 shrink-0 items-center rounded-full text-[13px] font-medium transition-colors ${placed ? 'bg-white text-stone-800 shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.06)]' : 'text-stone-500 hover:bg-stone-900/5'}`}>
            <button ref={placeRef} type="button" onClick={() => setPicking(true)} aria-label="Location" className={`flex h-full max-w-32 items-center pl-2.5 ${placed ? 'pr-1' : 'pr-2.5'}`}>
              <PlaceChip place={place} />
            </button>
            {placed && (
              <button type="button" onClick={() => onTarget(null)} aria-label="Remove location" className="flex h-full items-center pl-0.5 pr-2 text-stone-400 hover:text-stone-700">
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        )}
        <button
          type="submit" aria-label="Add" disabled={!text.trim()}
          className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-900 text-white transition-[opacity,transform,width,margin] duration-200 ease-spring active:scale-90 disabled:ml-0 disabled:w-0 disabled:scale-50 disabled:opacity-0"
        >
          <ArrowUpIcon className="h-[18px] w-[18px]" />
        </button>
      </div>
      {picking && (
        <LocationPicker
          anchor={placeRef.current} doc={doc} place={place}
          onPick={onTarget} onPickOnMap={onPickOnMap}
          onClose={() => setPicking(false)}
        />
      )}
    </form>
  )
}
