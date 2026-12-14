# موقع ببلوماني للنشر والتوزيع

موقع دار نشر: كتالوج الإصدارات، وبوابة للكتّاب (حاسبة تكلفة، إرسال المخطوط، متابعة المراحل لحظيًا)، ولوحة للطاقم بصلاحيات حسب الدور.

| الجزء | أين يعمل | التكلفة |
|---|---|---|
| الواجهة (React + Vite) | GitHub Pages | مجاني |
| الحسابات، البيانات، الصلاحيات، التحديث الفوري | Supabase (الخطة المجانية) | مجاني |
| المخطوطات وملفات المراحل | Cloudflare R2 (خاص) | مجاني حتى 10GB |
| أغلفة الكتالوج | Supabase Storage (عام) | ضمن 1GB المجانية |

## كيف تعمل الصلاحيات

كود الموقع عام، لذا **كل القواعد في قاعدة البيانات** ([supabase/migrations](supabase/migrations)):

- **الكاتب** يرى طلباته فقط، ويرفع مخطوطه ما دام الطلب قيد الدراسة، ويوافق على البروفة أو يطلب تعديلًا.
- **المدقق / المنسق / المصمم** يحدّث مراحل دوره فقط ويرفع ملفاتها.
- **لجنة القراءة** تدرس الطلبات وتقبل أو ترفض.
- **المدير** يملك كل شيء: الأسعار، المراحل، الكتالوج، الطاقم، والسعر النهائي.
- سعر الطلب يُحسب في قاعدة البيانات نفسها (لا يمكن التلاعب به من المتصفح).
- الملفات لا تُنزَّل إلا عبر الدالة `files` بروابط موقّعة تنتهي خلال 5 دقائق.

الاختبارات (44 حالة صلاحيات وسير عمل) مرّت على قاعدة PostgreSQL حقيقية.

---

## التشغيل لأول مرة

### 1. Supabase: قاعدة البيانات
1. افتح المشروع ← **SQL Editor** ← الصق محتوى [supabase/setup.sql](supabase/setup.sql) كاملًا ← **Run**.
2. **Authentication ← URL Configuration**:
   - Site URL: عنوان الموقع (مثل `https://your-domain.com`).
   - Redirect URLs: أضف `https://your-domain.com/**` و `http://localhost:5173/**`.
3. **الدخول بحساب Google فقط** (لا كلمات مرور ولا رسائل تفعيل):
   - في Google Cloud ← Google Auth Platform: أنشئ OAuth client من نوع *Web application*،
     وأضف في *Authorized redirect URIs*: `https://<PROJECT_REF>.supabase.co/auth/v1/callback`،
     وفي *Authorized JavaScript origins* عنوان الموقع. ثم من *Audience* اضغط **Publish app**.
   - في Supabase ← Authentication ← Sign In / Providers: فعّل **Google** وضع Client ID و Client Secret، وأوقف **Email**.
4. خذ من **Settings ← API Keys**: عنوان المشروع والمفتاح **Publishable** (يبدأ بـ `sb_publishable_`).
   ⚠️ المفتاح **Secret** (`sb_secret_`) لا يوضع في الموقع ولا يُرسل لأحد.

### 2. Cloudflare R2: تخزين الملفات
1. **R2 ← Enable** (يطلب بطاقة دفع، لا يُخصم شيء ضمن 10GB).
2. أنشئ Bucket خاصًا اسمه مثلًا `bibliomani-files` (لا تفعّل الوصول العام).
3. Bucket ← **Settings ← CORS Policy**:
   ```json
   [{
     "AllowedOrigins": ["https://your-domain.com", "http://localhost:5173"],
     "AllowedMethods": ["PUT", "GET", "HEAD"],
     "AllowedHeaders": ["content-type"],
     "ExposeHeaders": ["ETag"],
     "MaxAgeSeconds": 3600
   }]
   ```
4. **R2 ← Manage API Tokens ← Create API Token**: صلاحية *Object Read & Write* على هذا الـ Bucket فقط.
   احتفظ بـ Access Key ID و Secret Access Key و Account ID.

### 3. Supabase: دالة الملفات
```bash
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase secrets set \
  R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
  R2_BUCKET=bibliomani-files \
  ALLOWED_ORIGINS=https://your-domain.com,http://localhost:5173 \
  MAX_FILE_MB=50
npx supabase functions deploy files
```

### 4. GitHub Pages
1. ارفع المستودع إلى GitHub (الخطة المجانية تتطلب مستودعًا **عامًا**، وهذا آمن: لا أسرار في الكود).
2. **Settings ← Pages ← Source: GitHub Actions**.
3. **Settings ← Secrets and variables ← Actions ← Variables**:
   | المتغيّر | القيمة |
   |---|---|
   | `SUPABASE_URL` | `https://xxxx.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` |
   | `SITE_URL` | `https://your-domain.com` (أو `https://user.github.io/repo`) |
   | `SITE_BASE` | `/` مع نطاق خاص، أو `/repo/` بدونه |
4. كل `push` إلى `main` ينشر الموقع. ويُعاد البناء يوميًا تلقائيًا: يحدّث صفحات الكتب ويُبقي Supabase نشطًا (المشاريع المجانية تتوقف بعد 7 أيام بلا طلبات).
5. **نطاق خاص:** Settings ← Pages ← Custom domain، ثم سجل `CNAME` عند مزوّد النطاق يشير إلى `user.github.io`.

### 5. أول مدير
ادخل إلى الموقع مرة بحساب Google، ثم في **SQL Editor**:
```sql
update public.profiles set roles = '{owner}' where email = 'owner@example.com';
```
بعدها يضيف المدير بقية الطاقم من **لوحة الدار ← الطاقم**.

### 6. النسخ الاحتياطي الأسبوعي (اختياري لكن موصى به)
الخطة المجانية لا تعطي نسخًا قابلة للتنزيل. الملف [.github/workflows/backup.yml](.github/workflows/backup.yml) يأخذ نسخة كل أحد، يشفّرها، ويضعها في R2 تحت `backups/`.
أضف في **Secrets**: `SUPABASE_DB_URL` (من Connect ← Session pooler، مع كلمة مرور القاعدة)، `BACKUP_PASSPHRASE` (احفظها في مكان آمن)، `R2_ACCOUNT_ID`، `R2_ACCESS_KEY_ID`، `R2_SECRET_ACCESS_KEY`، `R2_BUCKET`.

للاستعادة: نزّل الملف، ثم
```bash
gpg -d db-YYYY-MM-DD.tgz.gpg | tar xz
psql "$DB_URL" -f dump/roles.sql -f dump/schema.sql -f dump/data.sql
```

---

## التطوير محليًا
```bash
cp .env.example .env.local   # ضع عنوان Supabase والمفتاح Publishable
npm install
npm run dev                  # http://localhost:5173
```

## أين أغيّر…
- **اسم الدار والتواصل والشعار النصي:** [src/config.ts](src/config.ts)
- **الشعار والصور:** [public/brand](public/brand)
- **الألوان والخطوط:** أعلى [src/styles.css](src/styles.css)
- **الأسعار والمراحل:** من لوحة المدير في الموقع، بلا برمجة.
- **تعديل قاعدة البيانات:** أضف ملف migration جديدًا في `supabase/migrations` (لا تعدّل القديم بعد التشغيل)، ثم أعد توليد `setup.sql`.
