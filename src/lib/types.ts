export type Role = 'owner' | 'reviewer' | 'proofreader' | 'formatter' | 'designer'
export type StageRole = Role | 'author'

export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string
  roles: Role[]
  created_at: string
}

export interface PriceItem { id: string; name: string }
export interface Pricing {
  currency: string
  min_pages: number
  max_pages: number
  min_copies: number
  max_copies: number
  sizes: (PriceItem & { page_cost: number })[]
  papers: (PriceItem & { factor: number })[]
  interior: (PriceItem & { factor: number })[]
  covers: (PriceItem & { cost: number })[]
  services: (PriceItem & { fixed: number; per_page: number; required?: boolean; default?: boolean })[]
  discounts: { from: number; percent: number }[]
  publisher_margin_percent: number
  note?: string
}

export interface QuoteOptions {
  pages: number
  copies: number
  size: string
  paper: string
  interior: string
  cover: string
  services: string[]
}

export interface Quote {
  pages: number
  copies: number
  per_copy_print: number
  printing: number
  discount_percent: number
  discount: number
  services: { id: string; name: string; amount: number }[]
  services_total: number
  publisher_fee: number
  publisher_share: number
  total: number
  per_copy_total: number
  currency: string
}

export interface Book {
  id: string
  slug: string
  title: string
  author_name: string
  description: string
  category: string
  cover_path: string | null
  price: number | null
  pages: number | null
  isbn: string
  publish_year: number | null
  buy_url: string
  is_published: boolean
  featured: boolean
  created_at: string
}

export type SubmissionStatus = 'submitted' | 'under_review' | 'accepted' | 'rejected' | 'in_production' | 'completed' | 'cancelled'

export interface Submission {
  id: string
  ref: number
  author_id: string
  title: string
  genre: string
  synopsis: string
  author_bio: string
  options: Partial<QuoteOptions>
  quote: Quote | null
  final_price: number | null
  status: SubmissionStatus
  decision_note: string
  created_at: string
  updated_at: string
}

export type StageStatus = 'pending' | 'in_progress' | 'changes_requested' | 'done'

export interface Stage {
  id: string
  submission_id: string
  position: number
  name: string
  description: string
  role: StageRole
  status: StageStatus
  note: string
  started_at: string | null
  completed_at: string | null
  updated_at: string
}

export interface StageTemplate {
  id: string
  position: number
  name: string
  description: string
  role: StageRole
  active: boolean
}

export interface EventRow {
  id: number
  submission_id: string
  stage_id: string | null
  actor_name: string
  kind: string
  message: string
  visible_to_author: boolean
  created_at: string
}

export interface Message {
  id: number
  submission_id: string
  sender_id: string | null
  sender_name: string
  from_staff: boolean
  internal: boolean
  body: string
  created_at: string
}

export interface FileRow {
  id: string
  submission_id: string
  stage_id: string | null
  kind: 'manuscript' | 'stage' | 'author'
  filename: string
  size: number
  mime: string
  uploaded_by: string | null
  uploader_name: string
  visible_to_author: boolean
  status: 'pending' | 'ready'
  created_at: string
}
