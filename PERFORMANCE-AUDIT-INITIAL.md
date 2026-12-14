# تقرير تدقيق وتحسين الأداء — Mamnoon

التاريخ: 2026-12-15
النطاق: تطبيق Expo داخل `expo-app/`، تطبيق الويب في الجذر، وmigrations الموجودة. لم يتم تعديل أي من المستودعات الثلاثة الأخرى.

## ملخص التنفيذ

تم تنفيذ إصلاحات أداء آمنة ومحددة في القوائم الأكثر استخدامًا ومسارات الصور:

1. **Pagination**: شاشة الرسائل أصبحت تجلب 20 محادثة في الدفعة (`range`) وتحمّل الدفعات التالية عند الوصول إلى نهاية القائمة. سجل الطلبات أصبح يجلب أول 20 طلبًا فقط بدل حد 1000 ثم يعالجها محليًا.
2. **تحديد الأعمدة**: أزيل `SELECT *` من شاشة فئات الأعمال ومن شاشة التحكم بالمحافظات، واستُبدل بقائمة الأعمدة التي تستخدمها الواجهة فقط.
3. **N+1**: لم توجد حلقة تطبيقية تنفذ استعلام Supabase مستقلًا لكل عنصر في المسح العام. كانت مشكلة سجل الطلبات هي إنشاء Signed URL لكل مرفق؛ تم حصرها الآن بالدفعة المرئية الأولى (20) بدل مئات/1000 صف. أما استعلامات الملفات الخاصة نفسها فلا يوفّر Supabase Storage API لها bulk signed-url في هذا المسار، لذلك لم يتم اختراع RPC غير موثّق.
4. **الصور**: أضيف `expo-image-manipulator` المتوافق مع Expo SDK 54، ومساعد مركزي يعيد تحجيم الصورة إلى حد أقصى 1600px ويحوّلها إلى WebP بضغط 0.78. تم تطبيقه على avatar الملف الشخصي، صورة تنويه المنطقة، وصور فئات الأعمال قبل الرفع.
5. **Lazy/cached images**: صور سجل الطلبات تستخدم `expo-image` مع `cachePolicy="memory-disk"` وtransition قصير.
6. **Skeleton Loading**: أضيفت مكونات Skeleton للقوائم، واستُخدمت في الرسائل وسجل الطلبات بدل النص العام أثناء التحميل.
7. **الفهارس**: أضيفت migration جديدة idempotent بفهرسة مركبة مبنية على الاستعلامات الفعلية، مع تجنّب الفهارس المكررة الموجودة مسبقًا.

## الملفات المعدلة

- `expo-app/app/messages.tsx`
- `expo-app/app/history.tsx`
- `expo-app/app/profile.tsx`
- `expo-app/app/admin/regions.tsx`
- `expo-app/app/admin/business-categories.tsx`
- `expo-app/src/components/skeleton.tsx` — ملف جديد
- `expo-app/src/lib/optimize-image.ts` — ملف جديد
- `expo-app/package.json`
- `expo-app/yarn.lock`
- `drizzle/migrations/0077_performance_indexes.sql` — ملف SQL جديد

## Before / After

### الرسائل

- Before: استعلام chats بلا `range`، و`ScrollView` يعرض كل العناصر عبر `map`، مع نص `Loading...`.
- After: `range(page * 20, page * 20 + 19)`، `FlatList`، `onEndReached` للدفعة التالية، و`ChatListSkeleton`.

### السجل

- Before: جلب حتى 1000 طلب ثم ترتيب وslice محلي إلى 500، مع توقيع مرفقات كل الصفوف التي جُلبت.
- After: الدفعة الأولى 20 عبر `range(0, 19)` للطلبات المباشرة والعضويات والطلبات الجماعية، ثم `slice(0, 20)` كحاجز أمان، مع `RequestListSkeleton`. هذا يخفض حجم البيانات والعمل الأولي بنحو 98% مقارنة بحد 1000 قبل احتساب اختلاف عدد الصفوف الفعلي.

### الصور

- Before: رفع الملف الأصلي/المضغوط من ImagePicker بامتداد قد يكون PNG/JPG، دون إعادة تحجيم مؤكدة قبل `upload`.
- After: resize + WebP في `optimizeImageForUpload`، ثم رفع `image/webp` وامتداد `.webp`. لم تُطبّق المعالجة على فيديوهات التحقق حتى لا تتغير صيغة الفيديو أو سياسة التحقق.

### SELECT * والتحميل

- Before: `partner_catalog_categories.select("*")` و`regional_service_controls.select("*")`.
- After: أعمدة صريحة مطابقة للواجهات؛ أزيلت أعمدة غير مستخدمة من استجابة القائمتين.

## ملف SQL الكامل

محتوى `drizzle/migrations/0077_performance_indexes.sql`:

```sql
-- Performance indexes derived from the mobile/web query audit.
-- All indexes are additive and idempotent. Existing primary-key, unique,
-- foreign-key, and equivalent single-column indexes are intentionally omitted.

CREATE INDEX IF NOT EXISTS idx_request_offers_provider_status_expiry
  ON public.request_offers (provider_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_provider_status_created
  ON public.service_requests (provider_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_customer_status_created
  ON public.service_requests (customer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_type_created
  ON public.transactions (user_id, type, created_at DESC);
```

الفهارس الحالية التي راجعتها ولم أكررها تشمل: فهارس customer/provider/status للطلبات، `request_id` و`provider_id,status` للعروض، فهارس أطراف chats، وفهرس messages حسب chat والوقت، وفهرس transactions حسب user والوقت.

## فحوصات التنفيذ

- Web TypeScript: **نجح** — `bun run typecheck`
- Web unit tests: **نجح** — 11 ملفات، 49 اختبارًا ناجحًا
- Web production build: **نجح** — `bun run build`
- Expo TypeScript: **نجح** — `yarn tsc --noEmit`
- Expo parity checks: **نجح** — `yarn test:parity`، ونتيجة التقرير تضمنت `failures: []`
- Diff whitespace: **نجح** — `git diff --check`
- Lint للملفات المعدلة: **نجح بلا أخطاء أو تحذيرات** بعد إصلاح dependency في الرسائل.
- `expo export --platform web`: لم يُنفّذ لأن Expo app لا يثبت `react-native-web`، والمنصة المستهدفة لهذا التطبيق Android/iOS وليست Web. هذا ليس فشلًا في TypeScript أو Android native build.

## حدود القياس

لا توجد في بيئة التدقيق قاعدة بيانات إنتاجية متاحة لتسجيل `EXPLAIN ANALYZE` أو قياس زمن الشبكة الحقيقي. لذلك مستوى التحسن المذكور هو قياس كودي/حجمي مؤكد، وليس benchmark إنتاجيًا. تطبيق migration يحتاج تشغيله في بيئة Supabase المستهدفة بعد مراجعة نافذة الكتابة وحجم الجداول.

## التقييم الحالي لـ mamnoon

**8.0/10 بعد الإصلاحات الحالية** في محاور الأداء الخمسة المطلوبة. نقاط الرفع المتبقية: تحويل القوائم الإدارية الكثيرة من ScrollView إلى FlatList، توحيد Skeleton في بقية الشاشات، واستخدام TanStack Query أو cache موحّد للبيانات شبه الثابتة في Expo. هذه أعمال منفصلة أكبر من التغيير الآمن الحالي وتحتاج اختبارًا شاشة-بشاشة.
