# MOPDF

أدوات PDF بالعربي. دمج وتقسيم، ترتيب وتدوير وحذف الصفحات، تحويل الصور من وإلى PDF، واستخراج النص القابل للتحديد.

المعالجة كلها جوّه المتصفح. الموقع بيقدّم ملفات JavaScript والخط والمكتبات من نفس الاستضافة. أداة استخراج النص بتقرأ النص الموجود في الـPDF، ودقة ترتيب النص بتعتمد على طريقة إنشاء الملف.

## النشر على GitHub Pages

من **Settings → Pages → Build and deployment** اختار **GitHub Actions**. لو مفيش تشغيل بدأ بعد التفعيل، افتح **Actions → Publish MOPDF → Run workflow**.

## التشغيل محليًا

```bash
npm install
npm run build
python3 -m http.server 8080 --directory dist
```

افتح [localhost:8080](http://localhost:8080).

Mohammed Hussein | [iegy.net](https://iegy.net/)
