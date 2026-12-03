@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"

title Altayeb ERP - New PC Setup
echo ========================================================================
echo   Altayeb Office Furniture — Enterprise Management System
echo   تجهيز النظام على جهاز ويندوز جديد (New Windows PC Setup)
echo ========================================================================
echo.

where winget >nul 2>&1
if errorlevel 1 (
  echo [WARN] winget غير متاح. تأكد من تثبيت Node.js 20+ و Google Chrome و Docker Desktop يدوياً.
) else (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo [1/5] جاري تثبيت Node.js LTS...
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  ) else (
    echo [1/5] Node.js مثبت بالفعل.
  )

  if not exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" if not exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    echo [2/5] جاري تثبيت Google Chrome...
    winget install -e --id Google.Chrome --accept-package-agreements --accept-source-agreements
  ) else (
    echo [2/5] Google Chrome مثبت بالفعل.
  )

  where docker.exe >nul 2>&1
  if errorlevel 1 (
    echo [3/5] جاري تثبيت Docker Desktop...
    winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements
  ) else (
    echo [3/5] Docker Desktop مثبت بالفعل.
  )
)

echo.
echo [4/5] تثبيت مكتبات الباك إند والفرونت إند...
if exist "backend\package.json" (
  pushd backend
  call npm install
  call npm run build
  popd
)
if exist "frontend\package.json" (
  pushd frontend
  call npm install
  popd
)

echo.
echo [5/5] التحقق من ملفات الإعدادات (.env)...
if not exist "backend\.env" (
  echo [WARN] ملف backend\.env غير موجود. انسخه من الجهاز القديم قبل التشغيل.
) else (
  echo [OK] ملف backend\.env موجود وجاهز.
)

echo.
echo ========================================================================
echo   اكتمل التجهيز! يمكنك الآن تشغيل Start-Control-Center.bat
echo ========================================================================
pause
