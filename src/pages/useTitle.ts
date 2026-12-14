import { useEffect } from 'react'
import { site } from '../config'

export function useTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} | ${site.name}` : `${site.name} | ${site.tagline}`
  }, [title])
}
