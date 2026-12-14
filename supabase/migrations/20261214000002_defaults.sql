-- Default pricing and production stages. These are placeholders: the owner
-- edits every number and stage from the staff dashboard (no SQL needed).

insert into public.settings (key, value) values ('pricing', $json$
{
  "currency": "دج",
  "min_pages": 16,
  "max_pages": 1500,
  "min_copies": 50,
  "max_copies": 5000,
  "sizes": [
    { "id": "a5",    "name": "A5 (14.8 × 21 سم)", "page_cost": 1.6 },
    { "id": "b5",    "name": "B5 (17 × 24 سم)",   "page_cost": 2.2 },
    { "id": "small", "name": "جيب (12 × 18 سم)",  "page_cost": 1.3 }
  ],
  "papers": [
    { "id": "white70", "name": "ورق أبيض 70 غ",  "factor": 1 },
    { "id": "cream80", "name": "ورق كريمي 80 غ", "factor": 1.25 }
  ],
  "interior": [
    { "id": "bw",    "name": "أبيض وأسود", "factor": 1 },
    { "id": "color", "name": "ملوّن",      "factor": 3.5 }
  ],
  "covers": [
    { "id": "soft",     "name": "غلاف عادي",                  "cost": 45 },
    { "id": "soft_lam", "name": "غلاف مقوّى بالسلوفان",        "cost": 70 },
    { "id": "flaps",    "name": "غلاف بأجنحة (ريفلي)",          "cost": 95 },
    { "id": "hard",     "name": "تجليد فاخر (غلاف صلب)",       "cost": 260 }
  ],
  "services": [
    { "id": "isbn",         "name": "ردمك والإيداع القانوني",     "fixed": 2500, "per_page": 0,  "required": true },
    { "id": "proofreading", "name": "التدقيق اللغوي",            "fixed": 0,    "per_page": 35, "default": true },
    { "id": "layout",       "name": "الإخراج والتنسيق الداخلي",   "fixed": 3000, "per_page": 10, "default": true },
    { "id": "cover_design", "name": "تصميم الغلاف",              "fixed": 7000, "per_page": 0,  "default": true },
    { "id": "promotion",    "name": "حملة ترويج على مواقع التواصل", "fixed": 6000, "per_page": 0 }
  ],
  "discounts": [
    { "from": 300,  "percent": 5 },
    { "from": 500,  "percent": 8 },
    { "from": 1000, "percent": 12 }
  ],
  "publisher_margin_percent": 15,
  "note": "الأسعار تقديرية، ويُثبَّت السعر النهائي في العقد بعد دراسة المخطوط."
}
$json$::jsonb)
on conflict (key) do nothing;

insert into public.settings (key, value) values ('site', $json$
{
  "submissions_open": true,
  "accepted_formats": ".doc, .docx, .pdf, .odt",
  "max_file_mb": 50
}
$json$::jsonb)
on conflict (key) do nothing;

insert into public.stage_templates (position, name, description, role) values
  (1, 'العقد والدفع',              'توقيع عقد النشر وتسديد الدفعة الأولى.',                  'owner'),
  (2, 'التدقيق اللغوي',            'مراجعة النص لغويًا ونحويًا وإملائيًا.',                  'proofreader'),
  (3, 'الإخراج والتنسيق الداخلي',  'تنسيق الصفحات والخطوط والهوامش وفق مقاس الكتاب.',      'formatter'),
  (4, 'تصميم الغلاف',              'تصميم الغلاف الأمامي والخلفي والكعب.',                  'designer'),
  (5, 'موافقة الكاتب على البروفة', 'يراجع الكاتب النسخة النهائية والغلاف ويوافق أو يطلب تعديلًا.', 'author'),
  (6, 'ردمك والإيداع القانوني',    'استخراج الرقم الدولي المعياري وإيداع الكتاب.',           'owner'),
  (7, 'الطباعة',                   'إرسال الكتاب إلى المطبعة ومتابعة الجودة.',               'owner'),
  (8, 'التسليم',                   'تسليم النسخ للكاتب وإدراج الكتاب في الكتالوج.',          'owner');
