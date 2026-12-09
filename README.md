# AOSO CUT

محرر فيديو لسطح المكتب على Windows، بواجهة عربية، ولا يحتوي على أي ميزات ذكاء اصطناعي. يعمل كله على جهازك.

A free Windows desktop video editor with an Arabic interface. No AI features; everything runs on your device.

© 2026 AWS ALRAMMAHI. Licensed under LGPL-3.0-or-later. Based on [OpenCut](https://github.com/OpenCut-app/OpenCut-classic) (MIT); see `NOTICE.md` and `README.OpenCut.md`.

## التنزيل / Download

### ⬇️ [تنزيل AOSO CUT لـ Windows](https://github.com/albeet22/aoso-cut/releases/latest/download/AOSO-CUT-Setup.exe)

الرابط يعطي دائمًا أحدث إصدار. شغّل الملف وسيُثبَّت التطبيق ويفتح مباشرة. التطبيق يحدّث نفسه بعد ذلك من الإعدادات ← التحديثات.

إذا ظهرت رسالة "Windows protected your PC" فهذا لأن الملف غير موقّع رقميًا: اضغط **More info** ثم **Run anyway**.

Always the latest version. If Windows SmartScreen warns, choose **More info → Run anyway** (the installer is not code-signed).

Requirements: Windows 10/11, 64-bit.

## بناء نسخة جديدة / Build a new installer

**Actions → Build AOSO CUT → Run workflow**، اكتب رقم الإصدار (مثل `1.0.1`). بعد حوالي 20 دقيقة يظهر المثبّت في **Releases**.

Pushing to the `release` branch also builds, using the version in `desktop/package.json`.

## الميزات / Features

- قص، تقسيم، تجميد إطار، سرعة ومنحنيات سرعة، عكس الفيديو
- كروما (شاشة خضراء)، 30 فلتر ألوان، إطارات مفتاحية
- تسجيل صوتي ومؤثرات صوت، مزامنة القص مع الإيقاع
- ترجمات SRT وكابشن متحرك (آلة كاتبة، كلمة بكلمة، كاريوكي)
- تقسيم الشاشة وصورة داخل صورة
- تصدير MP4 / WebM / GIF / MP3 / WAV حتى 4K، مع ملفات حتى 4GB
- نسخة احتياطية للمشروع (`.aosocut`)
- تصحيح ألوان: عجلات ألوان، منحنيات، HSL، واستيراد LUT ‏(`.cube`)
- معادل صوت، توحيد مستوى الصوت (‎−14 LUFS)، وخفض الموسيقى تلقائيًا تحت الكلام
- نصوص متدرجة ونيون ومجسمة، و11 مؤثرًا و8 انتقالات إضافية
- سرعة معاينة قابلة للضبط (نسخ مخففة 720p أو 540p)
- تحديث من داخل التطبيق: الإعدادات ← التحديثات
- مكتبة مؤثرات صوتية أصلية (35 صوتًا) تعمل بدون إنترنت
- قوالب جاهزة (عرض صور، ريلز، مقدمة يوتيوب، سفر، قبل/بعد، تهنئة عيد) وإعدادات تصدير لكل منصة
- دمج عدة مقاطع في مقطع واحد وفكّها، ومنحنيات حركة إضافية للإطارات المفتاحية
- تثبيت الفيديو المهتز، وتتبع جسم متحرك ليتبعه نص أو ملصق
- موسيقى خلفية أصلية يؤلفها التطبيق (لو-فاي، بوب، سينمائية، بيانو، إيقاع عربي) بطول الفيديو
- تحويل الفيديو الأفقي إلى عمودي أو مربع تلقائيًا مع تتبع مكان الحركة
- مزامنة عدة كاميرات أو ميكروفون خارجي بالصوت، وتصدير H.265 بحجم أصغر
- حواف دائرية وإطار وظل للمقاطع، وخلفيات متحركة
- رسم حر على الفيديو، وأسهم ودوائر وفقاعات كلام وأرقام خطوات ترسم نفسها
- صانع عرض الصور: حركة كاميرا وانتقالات وموسيقى على الإيقاع وعنوان
- طبقات بصرية أصلية: حرق فيلم، جمر، يراعات، بتلات، أوراق، فقاعات، نجوم، دخان
- عناوين سفلية ومقدمات وخواتيم جاهزة قابلة للتعديل
- تصدير عدة مقاسات (16:9 و9:16 و1:1 و4:5) دفعة واحدة
- مجلدات وتثبيت للمشاريع، وسجل نسخ تلقائي مع استعادة
- تخصيص اختصارات لوحة المفاتيح مع أنماط جاهزة وحفظها في ملف

## Layout

- `apps/web/` – the editor (Next.js)
- `desktop/` – the Electron shell and installer settings
- `.github/workflows/release.yml` – builds the Windows installer
