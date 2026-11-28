import { LinkIcon } from '../ui/icons'
import { findLinks } from './groups'

function short(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname === '/' ? '' : u.pathname
    return u.hostname.replace(/^www\./, '') + path
  } catch {
    return url
  }
}

/** Notes are plain text; the links in them are offered as buttons underneath. */
export function Links({ text, className = '' }: { text: string | undefined; className?: string }) {
  const links = findLinks(text ?? '')
  if (!links.length) return null
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {links.map((url) => (
        <a
          key={url} href={url} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}
          className="inline-flex max-w-full items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-blue-700 ring-1 ring-stone-900/10 transition-colors hover:bg-blue-50"
        >
          <LinkIcon className="h-3 w-3" />
          <span className="truncate">{short(url)}</span>
        </a>
      ))}
    </div>
  )
}
