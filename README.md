# AOSO CUT

محرر فيديو لسطح المكتب على Windows، بواجهة عربية، ولا يحتوي على أي ميزات ذكاء اصطناعي. يعمل كله على جهازك.

A private Windows desktop video editor with an Arabic interface. No AI features; everything runs on your device.

© 2026 AWS ALRAMMAHI. Licensed under LGPL-3.0-or-later. Based on [OpenCut](https://github.com/OpenCut-app/OpenCut-classic) (MIT); see `NOTICE.md` and `README.OpenCut.md`.

## التنزيل / Download

من صفحة **Releases** في هذا المستودع نزّل الملف `AOSO CUT Setup x.y.z.exe` وشغّله. التثبيت يحدّث النسخة القديمة ويحافظ على مشاريعك.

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

## Layout

- `apps/web/` – the editor (Next.js)
- `desktop/` – the Electron shell and installer settings
- `.github/workflows/release.yml` – builds the Windows installer
