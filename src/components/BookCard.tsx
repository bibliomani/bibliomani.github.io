import { Link } from 'react-router-dom'
import { coverUrl } from '../lib/supabase'
import type { Book } from '../lib/types'

const palette = ['#8b3a2f', '#1f5560', '#5b4a7a', '#3d6b45', '#7a5a2f', '#2f4a6b']
export function coverColor(seed: string): string {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}

export function Cover({ book }: { book: Pick<Book, 'title' | 'cover_path' | 'slug'> }) {
  const src = coverUrl(book.cover_path)
  if (src) return <div className="cover"><img src={src} alt={`غلاف ${book.title}`} loading="lazy" /></div>
  return <div className="cover placeholder" style={{ background: coverColor(book.slug) }}>{book.title}</div>
}

export function BookCard({ book }: { book: Book }) {
  return (
    <Link to={`/books/${book.slug}`} className="book-card">
      <Cover book={book} />
      <div>
        <div className="t">{book.title}</div>
        <div className="a">{book.author_name}</div>
      </div>
    </Link>
  )
}
