# MOPDF

أدوات PDF بالعربي. دمج وتقسيم، ترتيب وتدوير وحذف الصفحات، تحويل الصور من وإلى PDF، استخراج النص القابل للتحديد، ترقيم الصفحات، العلامات المائية، وضغط ملفات السكانر.

المعالجة كلها جوّه المتصفح. الموقع بيقدّم ملفات JavaScript والخط والمكتبات من نفس الاستضافة. أداة استخراج النص بتقرأ النص الموجود في الـPDF، ودقة ترتيب النص بتعتمد على طريقة إنشاء الملف.

## النشر على GitHub Pages

اختار **Deploy from a branch → main → /(root)** من **Settings → Pages** لنشر النسخة الجاهزة. المكتبات والخط العربي موجودين في `assets/`، والمعالجة كلها محلية داخل المتصفح. مصدر **GitHub Actions** مدعوم كمان وبيبني النسخة قبل نشرها.

عند تحديث إصدارات المكتبات، شغّل `npm install` و`npm run build`، وانسخ `dist/assets/` إلى `assets/` قبل النشر من الفرع.

## التشغيل محليًا

```bash
npm install
npm run build
python3 -m http.server 8080 --directory dist
```

افتح [localhost:8080](http://localhost:8080).

Mohammed Hussein | [iegy.net](https://iegy.net/)
