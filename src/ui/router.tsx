import { useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react'

// Rutas hash: compatibles con GitHub Pages bajo subruta (sin reescrituras de servidor).
export function parseHash(): string[] {
  const h = window.location.hash.replace(/^#\/?/, '')
  return h.split('/').filter(Boolean).map(decodeURIComponent)
}

export function useRoute(): string[] {
  const [route, setRoute] = useState(parseHash)
  useEffect(() => {
    const on = () => setRoute(parseHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export function go(path: string) {
  window.location.hash = path.startsWith('/') ? path : `/${path}`
}

export function Link({ to, children, ...rest }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={`#${to}`} {...rest}>
      {children}
    </a>
  )
}
