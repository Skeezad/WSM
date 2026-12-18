# ساخت WSM در ویندوز

این آرشیو سورس است. دیسک شخصی macOS، پکیج اپل، رمز، کلید SSH و کش مرورگر داخل آن نیست.

ابزارهای ساخت: Visual Studio 2022 Build Tools با Desktop development with C++ و Windows SDK، CMake 3.25 یا بالاتر، Rust 1.98.1 و Microsoft.Web.WebView2 SDK. برای تست رابط، Node.js 22 یا بالاتر لازم است. WebView2 Runtime نیز باید روی رایانهٔ اجرا نصب باشد.

در Developer PowerShell for VS 2022 اجرا کنید؛ مسیر SDK را با مسیر پوشهٔ استخراج‌شدهٔ WebView2 خودتان عوض کنید:

```powershell
cmake -S . -B build/native -A x64 -DWSM_WEBVIEW2_DIR=C:/SDK/WebView2
cmake --build build/native --config Release --parallel 4
cargo build --manifest-path vendor/reims-util/Cargo.toml --release --locked
ctest --test-dir build/native -C Release --output-on-failure
node --test tests/*.test.cjs
cargo test --manifest-path vendor/reims-util/Cargo.toml --locked
```

فایل‌های بومی در `build/native/bin/Release` و ابزار واردکردن پکیج در `vendor/reims-util/target/release/reims-util.exe` ساخته می‌شوند. هنگام جایگزینی در نسخهٔ قابل‌حمل، برنامه و سرویس WSM باید بسته باشند. پوشهٔ `src/wsm-manager` در نسخهٔ قابل‌اجرا با نام `ui` قرار می‌گیرد و اسکریپت‌های `src/wsm-guest` باید همراه آن باشند.

برای ساخت بستهٔ کامل، اجزای QEMU، reims-ctl و GPU نیز لازم‌اند؛ خودشان در این آرشیو کوچک سورس قرار ندارند. نسخه و نشانی سورس دقیقشان در `packaging/patches/QEMU-SOURCES.txt` آمده است. اگر بستهٔ قابل‌حمل همین نسخه را دارید، اجزای `runtime/reims-ctl/qemu/current`، `runtime/reims-ctl/prebuilt` و `cache/cargo/bin/reims-ctl.exe` همان ورودی‌های بسته‌ساز هستند. هیچ دیسک VM یا پوشهٔ تنظیمات شخصی را برای اشتراک‌گذاری کپی نکنید.

```powershell
./packaging/build-release.ps1 -Version Studio -BinDir ./build/native/bin/Release
```

## نصب با پکیج محلی

در راه‌اندازی، «انتخاب InstallAssistant.pkg یا ایمیج آفلاین» را بزنید. برنامه فایل اصلی را تغییر نمی‌دهد، نسخهٔ Intel آن را با کاتالوگ اپل تطبیق می‌دهد، ریکاوری را دانلود می‌کند و موقع ساخت ایمیج تمام قطعه‌های پکیج را بررسی می‌کند. اتصال اینترنت برای متادیتا، ریکاوری و اجزای راه‌اندازی لازم است؛ پکیج کامل دوباره دانلود نمی‌شود. اگر بررسی صحت ناموفق شود، نصب متوقف می‌شود.

نمای ریکاوری داخل برنامه فقط برای مشاهده و راهنمایی است؛ مراحل خودکار را هم‌زمان در پنجرهٔ دیگری تغییر ندهید. تست کامل نصب روی رایانه‌های دیگر هنوز انجام نشده است. گزینهٔ macOS 27 آزمایشی است.

اعلان‌ها و شرایط استفادهٔ کدها در `LICENSE`، `NOTICE` و فایل‌های مجوز پوشهٔ `vendor/reims-util` حفظ شده‌اند.
