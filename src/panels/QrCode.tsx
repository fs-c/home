import { useMemo } from 'react'
import { encode } from 'uqr'

/** Always black on white with the standard quiet zone, whatever surrounds it, so cameras can read it. */
export function QrCode({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(value, { ecc: 'M', border: 4 })
    let path = ''
    data.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`
    }))
    return { size, path }
  }, [value])

  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className={`bg-white ${className}`}>
      <path d={path} fill="#000" />
    </svg>
  )
}
