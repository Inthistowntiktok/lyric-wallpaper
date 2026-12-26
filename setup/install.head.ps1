# Lyric Wallpaper installer. Installs for your user account only, no admin needed.
# Every tool below is downloaded from its official source. See LICENSES.txt.
param([switch]$Uninstall, [switch]$FromSetup)
trap {
    if (-not $FromSetup) { break }
    Write-Host "`nSetup could not finish: $_" -ForegroundColor Red
    Read-Host 'Take a picture of this window if you need help, then press Enter to close it'
    exit 1
}
$ErrorActionPreference = 'Stop'
if ($FromSetup) { $Host.UI.RawUI.WindowTitle = 'Installing Lyric Wallpaper'; Write-Host 'Leave this window open. The downloads are big, so this can take a while.' }
$ProgressPreference = 'SilentlyContinue'
$App  = Join-Path $env:LOCALAPPDATA 'Programs\LyricWallpaper'
$Data = Join-Path $env:LOCALAPPDATA 'LyricWallpaper'
$Link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Lyric Wallpaper.lnk'

if ($Uninstall) {
    foreach ($p in $Link, $App, $Data) { if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
    Write-Host 'Lyric Wallpaper was removed. Your lyric files in Music\Lyric Wallpaper were kept.'
    return
}

function Step($t) { Write-Host "`n== $t" -ForegroundColor Magenta }
function Run($exe, [string[]]$a) {
    # Windows PowerShell can treat a program's warnings as errors, so judge by exit code only
    $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    & $exe @a | Out-Host
    $code = $LASTEXITCODE; $ErrorActionPreference = $old
    if ($code -ne 0) { throw "$exe stopped with code $code. Scroll up to see why." }
}
function Find-Python {
    $old = $ErrorActionPreference; $ErrorActionPreference = 'SilentlyContinue'
    try {
        $try = @()
        if (Get-Command py) { foreach ($v in '3.12', '3.13', '3.11') { $try += , @('py', "-$v") } }
        foreach ($v in '312', '313', '311') { $try += , @("$env:LOCALAPPDATA\Programs\Python\Python$v\python.exe") }
        foreach ($t in $try) {
            if ($t[0] -ne 'py' -and -not (Test-Path $t[0])) { continue }
            $rest = @($t | Select-Object -Skip 1) + @('-c', 'import sys,struct;print(sys.executable if struct.calcsize(chr(80))==8 else str())')
            $p = & $t[0] @rest 2>$null | Select-Object -Last 1
            if ($LASTEXITCODE -eq 0 -and $p -and (Test-Path $p)) { return $p }
        }
    } finally { $ErrorActionPreference = $old }
}
function Write-AppFile($name, $text) {
    [IO.File]::WriteAllText((Join-Path $App $name), $text, (New-Object Text.UTF8Encoding $false))
}

if (Get-Process LyricWallpaper -ErrorAction SilentlyContinue) { throw 'Lyric Wallpaper is open. Close it, then run this again.' }
$free = (Get-PSDrive ($env:LOCALAPPDATA.Substring(0, 1))).Free / 1GB
if ($free -lt 10) { throw ('This needs about 10 GB free. You have {0:N1} GB.' -f $free) }

Step 'Finding Python'
$py = Find-Python
if (-not $py) {
    # straight from python.org, for this user only, and only if it is signed by Python
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $exe = Join-Path $env:TEMP 'python-3.12.10-amd64.exe'
    Write-Host 'Downloading Python 3.12'
    Invoke-WebRequest 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe' -OutFile $exe -UseBasicParsing
    $sig = Get-AuthenticodeSignature $exe
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Python Software Foundation') { Remove-Item $exe; throw 'The Python download was damaged. Run this again.' }
    $done = Start-Process $exe -ArgumentList '/quiet', 'InstallAllUsers=0', 'PrependPath=0', 'Include_test=0' -Wait -PassThru
    Remove-Item $exe
    if ($done.ExitCode -notin 0, 3010) { throw "Python's installer stopped with code $($done.ExitCode)." }
    $py = Find-Python
    if (-not $py) { throw 'Python was installed but not found. Open a new PowerShell window and run this again.' }
}
Write-Host $py

if (-not (Test-Path "$env:SystemRoot\System32\msvcp140.dll") -and (Get-Command winget -ErrorAction SilentlyContinue)) {
    Step 'Adding a Microsoft runtime (Windows may ask for permission)'
    try { Run 'winget' @('install', '--id', 'Microsoft.VCRedist.2015+.x64', '-e', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements') } catch { Write-Host 'Skipped. If the next steps fail, install the Visual C++ Redistributable from Microsoft.' }
}

Step 'Copying the app'
New-Item -ItemType Directory -Force $App | Out-Null
##FILES##

Step 'Downloading the planet pictures (about 40 MB)'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$maps = Join-Path $App 'worlds'
New-Item -ItemType Directory -Force $maps | Out-Null
# each picture comes from this exact version of the project and must match its fingerprint
$from = 'https://raw.githubusercontent.com/Inthistowntiktok/lyric-wallpaper/##COMMIT##/src/worlds/'
foreach ($line in @'
##MAPS##
'@ -split '\r?\n') {
    $hash, $name = $line -split ' ', 2
    if (-not $name) { continue }
    $file = Join-Path $maps $name
    for ($try = 1; -not (Test-Path $file) -or (Get-FileHash $file -Algorithm SHA256).Hash -ne $hash; $try++) {
        if ($try -gt 4) { throw "The picture $name could not be downloaded. Check your internet and run this again." }
        try { Invoke-WebRequest ($from + $name) -OutFile $file -UseBasicParsing } catch { Start-Sleep -Seconds (2 * $try) }
    }
}
Step 'Installing the speech tools'
$venv = Join-Path $App 'venv'
$vpy = Join-Path $venv 'Scripts\python.exe'
if (-not (Test-Path $vpy)) { Run $py @('-m', 'venv', $venv) }
Run $vpy @('-m', 'pip', 'install', '--upgrade', 'pip')
Run $vpy @('-m', 'pip', 'install', 'faster-whisper==1.2.1', 'ctranslate2==4.9.5', 'av==16.1.0', 'pywebview==6.2.1')
Run $vpy @('-m', 'pip', 'install', 'PyAudioWPatch', 'winrt-runtime>=4,<5', 'winrt-Windows.Media.Control', 'winrt-Windows.Storage.Streams', 'winrt-Windows.Foundation', 'winrt-Windows.Foundation.Collections')
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    Step 'Adding graphics card support (about 1.3 GB)'
    Run $vpy @('-m', 'pip', 'install', 'nvidia-cublas-cu12', 'nvidia-cudnn-cu12==9.*')
}

Step 'Downloading the speech model (up to about 3 GB, one time)'
$main = Join-Path $App 'app.py'
Run $vpy @($main, '--get-model')

Step 'Adding it to the Start menu'
$exe = Join-Path $venv 'Scripts\LyricWallpaper.exe'
$own = Join-Path $PSScriptRoot 'LyricWallpaper.exe'
if (Test-Path $own) { Copy-Item $own $exe -Force }
$ico = Join-Path $App 'app.ico'
Run $vpy @($main, '--icon', $ico)
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($Link)
if (Test-Path $exe) { $s.TargetPath = $exe; $s.Arguments = '' }
else { $s.TargetPath = Join-Path $venv 'Scripts\pythonw.exe'; $s.Arguments = '"' + $main + '"' }
$s.WorkingDirectory = $App
$s.IconLocation = if (Test-Path $exe) { "$exe,0" } else { $ico }
$s.Description = 'Animated lyrics from your own songs'
$s.Save()

Write-Host "`nDone. Press the Windows key and type: Lyric Wallpaper" -ForegroundColor Green
if ($FromSetup) { exit 0 }
Start-Process $Link
