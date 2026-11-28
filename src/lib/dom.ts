const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file'])

/** True if keyboard shortcuts should be ignored because the user is typing. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el?.closest) return false
  if (el.closest('textarea, select, [contenteditable]')) return true
  const input = el.closest('input')
  return !!input && !NON_TEXT_INPUTS.has(input.type)
}

/**
 * Resolves a theme variable (e.g. `--color-stone-100`) to a `#rrggbb` string, for APIs that can't parse
 * Tailwind's oklch values. Painted and read back, as browsers differ in how they report such a color.
 */
export function cssColor(variable: string): string {
  const cached = cssColors.get(variable)
  if (cached) return cached
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
  cssColors.set(variable, hex)
  return hex
}
const cssColors = new Map<string, string>()
