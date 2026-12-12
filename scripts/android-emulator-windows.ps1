#Requires -Version 5.1
<#
.SYNOPSIS
  Installs and runs the SWOLO debug APK on a local Android emulator on Windows.

.DESCRIPTION
  Appetize's free plan limits each session to 3 minutes, gives 30 minutes per
  month and puts every start in a throttled queue, so it cannot run a full test
  pass. This script uses the free Google emulator on the tester's own computer
  instead.

  It downloads what it needs (Android command-line tools, a JDK when Java is
  missing, platform-tools, the emulator, one system image), creates an AVD,
  starts it, installs the APK and opens the app. It is safe to run again: an
  existing AVD and an existing SDK are reused.

.PARAMETER ApkPath
  Path to the debug APK. Defaults to build/SwoloApp-debug.apk next to this
  repository's scripts folder.

.PARAMETER AvdName
  Name of the virtual device. Default: swolo-test.

.PARAMETER SystemImage
  System image to install. Default: system-images;android-36;google_apis;x86_64
  (Android 16, which matches the app's targetSdk). Use
  system-images;android-30;google_apis;x86_64 for an older device test.

.PARAMETER VerifyLink
  Optional swolo:// link to open in the app after it starts, for example
  "swolo://auth/verify-email?token=...". The link is passed to the app as an
  intent, the same way a mail app would open it.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\android-emulator-windows.ps1 `
    -ApkPath "$env:USERPROFILE\Downloads\SwoloApp-debug.apk"

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\android-emulator-windows.ps1 `
    -VerifyLink "swolo://auth/verify-email?token=PASTE_TOKEN"
#>
[CmdletBinding()]
param(
    [string]$ApkPath = "",
    [string]$AvdName = "swolo-test",
    [string]$SystemImage = "system-images;android-36;google_apis;x86_64",
    [string]$VerifyLink = ""
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$AppPackage = "com.swolo.app.debug"
$AppActivity = "com.swolo.app.debug/com.swolo.app.MainActivity"
$CommandLineToolsUrl = "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip"

function Write-Step([string]$Message) {
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Stop-WithMessage([string]$Message) {
    Write-Host ""
    Write-Host "ERROR: $Message" -ForegroundColor Red
    exit 1
}

function Invoke-Download([string]$Uri, [string]$OutFile) {
    Write-Host "    downloading $Uri"
    Invoke-WebRequest -Uri $Uri -OutFile $OutFile -UseBasicParsing
    if (-not (Test-Path $OutFile)) { Stop-WithMessage "download failed: $Uri" }
}

function Expand-Zip([string]$Zip, [string]$Destination) {
    if (Test-Path $Destination) { Remove-Item -Recurse -Force $Destination }
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    if (Get-Command tar.exe -ErrorAction SilentlyContinue) {
        & tar.exe -xf $Zip -C $Destination
        if ($LASTEXITCODE -eq 0) { return }
    }
    Expand-Archive -Path $Zip -DestinationPath $Destination -Force
}

# ---------------------------------------------------------------- APK

if ([string]::IsNullOrWhiteSpace($ApkPath)) {
    $ApkPath = Join-Path (Split-Path $PSScriptRoot -Parent) "build\SwoloApp-debug.apk"
}
if (-not (Test-Path $ApkPath)) {
    Stop-WithMessage "APK not found at $ApkPath. Pass -ApkPath with the downloaded file."
}
$ApkPath = (Resolve-Path $ApkPath).Path
$apkSizeMb = [math]::Round((Get-Item $ApkPath).Length / 1MB, 1)
Write-Step "APK: $ApkPath ($apkSizeMb MB)"

# ---------------------------------------------------------------- SDK root

$SdkRoot = ""
if ($env:ANDROID_SDK_ROOT) { $SdkRoot = $env:ANDROID_SDK_ROOT }
elseif ($env:ANDROID_HOME) { $SdkRoot = $env:ANDROID_HOME }
else { $SdkRoot = Join-Path $env:LOCALAPPDATA "Android\Sdk" }
Write-Step "Android SDK: $SdkRoot"

# ---------------------------------------------------------------- Java

$JavaHome = $env:JAVA_HOME
$javaCommand = Get-Command java -ErrorAction SilentlyContinue
if ([string]::IsNullOrWhiteSpace($JavaHome) -and $javaCommand) {
    $JavaHome = Split-Path (Split-Path $javaCommand.Source -Parent) -Parent
}
if ([string]::IsNullOrWhiteSpace($JavaHome) -or -not (Test-Path (Join-Path $JavaHome "bin\java.exe"))) {
    Write-Step "Java 17 is missing; downloading a local copy (used only by this script)"
    $jdkZip = Join-Path $env:TEMP "swolo-jdk17.zip"
    Invoke-Download "https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse" $jdkZip
    $javaRoot = Join-Path $env:LOCALAPPDATA "Android\jdk-17"
    Expand-Zip $jdkZip $javaRoot
    $inner = Get-ChildItem -Path $javaRoot -Directory | Where-Object { $_.Name -like "jdk-17*" } | Select-Object -First 1
    if (-not $inner) { Stop-WithMessage "the JDK download did not unpack as expected in $javaRoot" }
    $JavaHome = $inner.FullName
}
$env:JAVA_HOME = $JavaHome
$env:PATH = (Join-Path $JavaHome "bin") + ";" + $env:PATH
Write-Host "    JAVA_HOME=$JavaHome"

# ---------------------------------------------------------------- command-line tools

$cmdlineTools = Join-Path $SdkRoot "cmdline-tools\latest"
$sdkManager = Join-Path $cmdlineTools "bin\sdkmanager.bat"
$avdManager = Join-Path $cmdlineTools "bin\avdmanager.bat"

if (-not (Test-Path $sdkManager)) {
    Write-Step "Installing the Android command-line tools"
    $toolsZip = Join-Path $env:TEMP "swolo-cmdline-tools.zip"
    Invoke-Download $CommandLineToolsUrl $toolsZip
    $extract = Join-Path $env:TEMP "swolo-cmdline-tools"
    Expand-Zip $toolsZip $extract
    $source = Join-Path $extract "cmdline-tools"
    if (-not (Test-Path $source)) { Stop-WithMessage "the command-line tools did not unpack as expected" }
    New-Item -ItemType Directory -Force -Path (Split-Path $cmdlineTools -Parent) | Out-Null
    if (Test-Path $cmdlineTools) { Remove-Item -Recurse -Force $cmdlineTools }
    Move-Item $source $cmdlineTools
}

# ---------------------------------------------------------------- packages

Write-Step "Accepting the SDK licences"
$licenceAnswers = ("y`r`n" * 40)
$licenceAnswers | & $sdkManager "--sdk_root=$SdkRoot" "--licenses" | Out-Null
Write-Host "    done (a licence that is already accepted prints nothing)"

Write-Step "Installing platform-tools, the emulator and $SystemImage"
& $sdkManager "--sdk_root=$SdkRoot" "platform-tools" "emulator" $SystemImage
if ($LASTEXITCODE -ne 0) { Stop-WithMessage "sdkmanager failed; read the message above" }

$adb = Join-Path $SdkRoot "platform-tools\adb.exe"
$emulator = Join-Path $SdkRoot "emulator\emulator.exe"
if (-not (Test-Path $adb)) { Stop-WithMessage "adb.exe was not installed in $SdkRoot" }
if (-not (Test-Path $emulator)) { Stop-WithMessage "emulator.exe was not installed in $SdkRoot" }

# ---------------------------------------------------------------- virtual device

Write-Step "Creating the virtual device '$AvdName'"
$knownAvds = @()
try {
    $knownAvds = & $emulator "-list-avds"
} catch {
    $knownAvds = @()
}
if ($knownAvds -contains $AvdName) {
    Write-Host "    it already exists; reusing it"
} else {
    "no" | & $avdManager "create" "avd" "-n" $AvdName "-k" $SystemImage "--force"
    if ($LASTEXITCODE -ne 0) { Stop-WithMessage "avdmanager could not create the device" }
}

# ---------------------------------------------------------------- start

Write-Step "Starting the emulator (the first start can take several minutes)"
& $adb "start-server" | Out-Null
Start-Process -FilePath $emulator -ArgumentList @("-avd", $AvdName, "-no-snapshot-load", "-no-boot-anim", "-gpu", "auto") -WindowStyle Minimized

Write-Host "    waiting for the device"
& $adb "wait-for-device"

$deadline = (Get-Date).AddMinutes(10)
$booted = ""
while ((Get-Date) -lt $deadline) {
    $booted = (& $adb "shell" "getprop" "sys.boot_completed" 2>$null | Out-String).Trim()
    if ($booted -eq "1") { break }
    Start-Sleep -Seconds 3
}
if ($booted -ne "1") {
    Stop-WithMessage @"
the emulator did not finish starting. Common causes on Windows:
  - hardware acceleration is off (turn on Windows Hypervisor Platform or
    install the Android Emulator hypervisor driver in the SDK Manager);
  - this computer is a virtual machine without nested virtualisation.
Run the same script once with -SystemImage "system-images;android-30;google_apis;x86_64"
and a 1080p screen if memory is short.
"@
}
Write-Host "    the device is ready"

# ---------------------------------------------------------------- install

Write-Step "Installing the app"
$installOutput = (& $adb "install" "-r" "-g" $ApkPath | Out-String)
Write-Host $installOutput.Trim()
if ($installOutput -notmatch "Success") {
    Stop-WithMessage "adb could not install the APK; read the message above"
}

Write-Step "Opening the app"
& $adb "shell" "am" "start" "-n" $AppActivity | Out-Null

if (-not [string]::IsNullOrWhiteSpace($VerifyLink)) {
    Write-Step "Sending the deep link to the app"
    & $adb "shell" "am" "start" "-a" "android.intent.action.VIEW" "-d" $VerifyLink | Out-Null
}

Write-Host ""
Write-Host "The app is running in the emulator window." -ForegroundColor Green
Write-Host "Useful commands:"
Write-Host "  logcat:      `"$adb`" logcat -s SwoloApp"
Write-Host "  deep link:   `"$adb`" shell am start -a android.intent.action.VIEW -d `"swolo://auth/verify-email?token=TOKEN`""
Write-Host "  uninstall:   `"$adb`" uninstall $AppPackage"
Write-Host "  stop:        close the emulator window"
Write-Host ""
Write-Host "The app talks to the origins it was built with. A build made with the"
Write-Host "Codespace or tunnel origins works on this emulator without extra setup."
