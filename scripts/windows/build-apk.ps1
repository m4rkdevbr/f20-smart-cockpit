# Gera o APK do F20 Cockpit (Capacitor) e, se houver tablet conectado por USB com depuração ativa, instala direto.
#   powershell -ExecutionPolicy Bypass -File scripts\windows\build-apk.ps1
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
$env:JAVA_HOME = (Get-ChildItem 'C:\Program Files\Android' -Recurse -Filter java.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Directory.Parent.FullName
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
Write-Host "Java: $env:JAVA_HOME" -ForegroundColor DarkGray

Push-Location "$root\cockpit-ui"
npm run build
npx cap sync android
Push-Location android
.\gradlew.bat assembleDebug --no-daemon -q
Pop-Location; Pop-Location

$apk = "$root\cockpit-ui\android\app\build\outputs\apk\debug\app-debug.apk"
$out = "$env:USERPROFILE\Downloads\F20-Cockpit.apk"
Copy-Item $apk $out -Force
Write-Host "APK: $out" -ForegroundColor Green

$adb = (Get-Command adb -ErrorAction SilentlyContinue).Source
if ($adb -and ((& $adb devices) -match "`tdevice")) {
  Write-Host "Instalando no tablet conectado..." -ForegroundColor Cyan
  & $adb install -r $out
  & $adb shell monkey -p app.f20cockpit -c android.intent.category.LAUNCHER 1 | Out-Null
} else {
  Write-Host "Nenhum tablet com depuração USB conectado: copie o APK para o tablet e instale por lá." -ForegroundColor Yellow
}
