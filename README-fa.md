# BattleShip Online — نسخه مستقل برای GitHub Pages

این پروژه یک بازی دونفره مستقل با HTML/CSS/JavaScript است؛ بازی داخل iframe یا Scratch اجرا نمی‌شود. ورود گوگل، اتاق خصوصی، چیدمان کشتی‌ها، صفحه زنده دو بازیکن و تاریخچه از Firebase استفاده می‌کنند.

## فایل‌ها

- `index.html` — صفحه اصلی
- `styles.css` — ظاهر واکنش‌گرا و مدرن
- `app.js` — منطق بازی و ارتباط Firebase
- `firebase-config.js` — تنظیمات اتصال Firebase شما
- `database.rules.json` — قواعد اولیه امنیت Realtime Database

## مرحله ۱: ساخت پروژه Firebase

1. وارد [Firebase Console](https://console.firebase.google.com/) شو و یک پروژه جدید بساز.
2. در Project Overview یک Web App اضافه کن.
3. تنظیمات Web App پروژه `battleship-d1431` که برای این نسخه فرستادی از قبل در فایل `firebase-config.js` وارد شده است؛ نیازی به ویرایش این فایل نیست. این تنظیمات شامل apiKey، authDomain، databaseURL، projectId، storageBucket، messagingSenderId، appId و measurementId است.
4. مطمئن شو Realtime Database ساخته شده و `databaseURL` دقیقاً همان آدرسی است که Firebase نشان می‌دهد. آدرس دیتابیس ممکن است با منطقه متفاوت باشد؛ آدرس را حدس نزن.

**پروژه متصل‌شده:** `battleship-d1431`. آدرس Realtime Database و اطلاعات Web App که در گفتگو فرستادی در فایل تنظیمات ثبت شده‌اند. Web API key برای اپ‌های وب شناسه عمومی پروژه است؛ امنیت داده‌ها باید با Database Rules و Authentication تأمین شود. کلید Admin و Service Account را هرگز در سایت یا GitHub قرار نده.

## مرحله ۲: فعال کردن ورود گوگل

1. Firebase Console → Authentication → Sign-in method (یا Sign-in providers).
2. Google را فعال و ذخیره کن.
3. Authentication → Settings → Authorized domains.
4. دامنه GitHub Pages را اضافه کن؛ فقط نام دامنه را وارد کن، مثل `USERNAME.github.io`، نه `https://` و نه مسیر مخزن.
5. اگر سایت روی دامنه سفارشی است، همان دامنه را هم اضافه کن.

## مرحله ۳: تنظیم Realtime Database Rules

1. Firebase Console → Realtime Database → Rules.
2. محتوای فایل `database.rules.json` را در بخش Rules جایگزین کن.
3. Publish را بزن. تا وقتی این مرحله انجام نشده، عملیات اتاق و بازی ممکن است با `PERMISSION_DENIED` مواجه شود.

**توجه امنیتی:** این قواعد، خواندن صفحه کشتی هر بازیکن را به خود او محدود می‌کنند و عضویت در اتاق را کنترل می‌کنند؛ اما منطق مسابقه هنوز از سمت مرورگر اجرا می‌شود. برای مسابقات دارای رتبه‌بندی رسمی یا حساس، باید اعتبارسنجی حرکات و نتیجه با Cloud Functions یا یک سرور مورداعتماد هم انجام شود. اطلاعات Firebase Web Config محرمانه نیست؛ امنیت را با Rules نگه دار و هرگز کلید Admin یا Service Account را داخل سایت قرار نده.

## مرحله ۴: انتشار در GitHub Pages

1. ZIP را استخراج کن.
2. **محتویات داخل پوشه** را در ریشه مخزن GitHub بارگذاری کن؛ `index.html` باید مستقیماً در ریشه باشد.
3. در مخزن، Settings → Pages را باز کن.
4. Source را روی `Deploy from a branch` بگذار.
5. Branch را `main` و پوشه را `/(root)` انتخاب کن و Save بزن.
6. پس از پایان انتشار، آدرس GitHub Pages را باز کن.

## روش بازی

1. هر دو بازیکن با حساب گوگل وارد می‌شوند.
2. بازیکن اول «ساخت اتاق جدید» را می‌زند و کد ۶ رقمی را می‌فرستد.
3. بازیکن دوم کد را در «پیوستن به اتاق» وارد می‌کند.
4. هر دو ناوگان خود را دستی یا با «چیدمان خودکار» می‌چینند و «تأیید چیدمان» را می‌زنند.
5. بعد از آماده شدن هر دو نفر، بازی آغاز می‌شود. میزبان شروع‌کننده است؛ هر حرکت نوبت را به نفر دیگر می‌دهد.
6. پایان بازی در تاریخچه هر دو حساب ثبت می‌شود.

## محدودیت‌ها و نکات

- اتصال اینترنت و تنظیمات پروژه Firebase الزامی است؛ اطلاعات Web App پروژه `battleship-d1431` در بسته وارد شده‌اند.
- این نسخه برای بازی دوستانه دونفره طراحی شده است؛ اتاق عمومی، چت، ربات و مسابقات رتبه‌بندی‌شده ندارد.
- برای جلوگیری از افشای چیدمان حریف، هر بازیکن فقط مسیر صفحه خودش را می‌خواند؛ نتیجه برخورد توسط مرورگر بازیکن هدف ثبت می‌شود.
- اگر دامنه یا قواعد دیتابیس درست تنظیم نشده باشد، پیام خطا در صفحه نشان داده می‌شود.
- از قرار دادن اطلاعات حساس یا کلیدهای مدیریتی در مخزن GitHub خودداری کن.

## فناوری‌ها

HTML، CSS، JavaScript Modules و Firebase JavaScript SDK `13.5.1` از CDN رسمی Google.

راهنمای Firebase: https://firebase.google.com/docs/web/setup
ورود گوگل: https://firebase.google.com/docs/auth/web/google-signin
قواعد Realtime Database: https://firebase.google.com/docs/database/security
راهنمای GitHub Pages: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site


## عیب‌یابی ورود با گوگل

- برای اولین بار که روی «ساخت حساب / ورود با گوگل» کلیک می‌کنی، Firebase کاربر را در Authentication ایجاد می‌کند؛ دکمه جداگانه ثبت‌نام لازم نیست.
- اگر دکمه واکنش نشان نداد، صفحه را با Ctrl+Shift+R تازه‌سازی کن و مطمئن شو `index.html` و `app.js` هر دو از نسخه جدید هستند.
- اگر پیام `unauthorized-domain` دیدی، دامنه دقیق GitHub Pages (مثلاً `username.github.io`) را در Authentication → Settings → Authorized domains اضافه کن.
- اگر پیام `operation-not-allowed` دیدی، Authentication → Sign-in method → Google را فعال کن.
- اگر پیغام بارگذاری نشدن برنامه دیدی، اینترنت و دسترسی مرورگر به `www.gstatic.com` را بررسی کن.
- اگر پنجره گوگل باز نمی‌شود، اجازه Pop-ups را برای سایت فعال کن؛ برنامه تلاش می‌کند در صورت مسدود شدن پنجره از انتقال به صفحه ورود استفاده کند.
