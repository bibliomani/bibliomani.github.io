// After `vite build`: give every public route its own HTML file so GitHub
// Pages answers 200 (not 404), and so links shared on Facebook/WhatsApp and
// Google results show each book's real title, description and cover.
// Runs in GitHub Actions on every push and once a day.

import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve('dist')
const base = (process.env.VITE_BASE || '/').replace(/\/?$/, '/')
const siteUrl = (process.env.SITE_URL || '').replace(/\/$/, '')
const supaUrl = process.env.VITE_SUPABASE_URL
const supaKey = process.env.VITE_SUPABASE_KEY
const siteName = 'ببلوماني للنشر والتوزيع'
const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')

const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const abs = (p) => (siteUrl ? `${siteUrl}${p}` : p)

function page({ route, title, description, image, body = '' }) {
  const url = abs(`${base}${route}`.replace(/\/+$/, '/') )
  const fullTitle = title ? `${title} | ${siteName}` : siteName
  const desc = (description || '').replace(/\s+/g, ' ').slice(0, 200)
  const img = image || abs(`${base}brand/brand.jpg`)
  const meta = [
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:site_name" content="${esc(siteName)}" />`,
    `<meta property="og:type" content="${route.startsWith('books/') ? 'book' : 'website'}" />`,
    `<meta property="og:title" content="${esc(fullTitle)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:image" content="${esc(img)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:locale" content="ar_DZ" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join('\n    ')
  let html = template
    .replace(/<title>.*?<\/title>/, `<title>${esc(fullTitle)}</title>`)
    .replace('<!--meta-->', meta)
  if (desc) html = html.replace(/<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${esc(desc)}" />`)
  if (body) html = html.replace('<!--prerender-->', body)
  const out = path.join(dist, route, 'index.html')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, html)
  return url
}

const urls = []
urls.push(page({ route: '', title: '', description: 'إصدارات ببلوماني للنشر والتوزيع، وبوابة الكتّاب لتقديم مخطوطاتهم وحساب تكلفة النشر ومتابعة كتبهم مرحلة بمرحلة.' }))
urls.push(page({ route: 'books/', title: 'إصداراتنا', description: 'كل كتب ببلوماني للنشر والتوزيع.' }))
urls.push(page({ route: 'publish/', title: 'انشر كتابك', description: 'احسب تكلفة نشر كتابك فورًا وأرسل مخطوطك للدراسة، ثم تابع كل مرحلة من حسابك.' }))
urls.push(page({ route: 'privacy/', title: 'سياسة الخصوصية', description: 'كيف تتعامل ببلوماني للنشر والتوزيع مع بياناتك.' }))
for (const r of ['login/', 'signup/', 'forgot/', 'reset/', 'submit/', 'account/', 'staff/']) page({ route: r, title: '' })

// Any other path (e.g. /account/s/<id>) falls back to the app.
fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'))

let books = []
if (supaUrl && supaKey) {
  try {
    const res = await fetch(`${supaUrl}/rest/v1/books?select=slug,title,author_name,description,cover_path,updated_at&is_published=eq.true&order=created_at.desc`, {
      headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` },
    })
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
    books = await res.json()
  } catch (e) {
    console.warn('prerender: could not fetch books, skipping book pages:', e.message)
  }
} else {
  console.warn('prerender: VITE_SUPABASE_URL / VITE_SUPABASE_KEY not set, skipping book pages')
}

for (const b of books) {
  const cover = b.cover_path ? `${supaUrl}/storage/v1/object/public/covers/${b.cover_path}` : undefined
  const body = `<article style="max-width:720px;margin:3rem auto;padding:0 1rem;font-family:sans-serif">`
    + `<h1>${esc(b.title)}</h1><p>${esc(b.author_name)}</p><p>${esc(b.description)}</p></article>`
  urls.push(page({ route: `books/${b.slug}/`, title: `${b.title} — ${b.author_name}`, description: b.description || `${b.title}، ${b.author_name}`, image: cover, body }))
}

if (siteUrl) {
  const today = new Date().toISOString().slice(0, 10)
  fs.writeFileSync(path.join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
    + urls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${today}</lastmod></url>`).join('\n')
    + `\n</urlset>\n`)
  fs.writeFileSync(path.join(dist, 'robots.txt'),
    `User-agent: *\nDisallow: ${base}account/\nDisallow: ${base}staff/\nDisallow: ${base}submit/\nSitemap: ${siteUrl}${base}sitemap.xml\n`)
  const host = new URL(siteUrl).host
  if (!host.endsWith('github.io')) fs.writeFileSync(path.join(dist, 'CNAME'), host + '\n')
}

console.log(`prerender: ${urls.length} public pages, ${books.length} books`)
