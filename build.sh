#!/bin/sh
# Builds LyricWallpaperSetup.exe on Linux.
# Needs: python3, nsis, and gcc-mingw-w64-x86-64 (Debian and Ubuntu package names).
set -e
cd "$(dirname "$0")/setup"
x86_64-w64-mingw32-windres launcher.rc -O coff -o launcher.res
x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows launcher.c launcher.res -o LyricWallpaper.exe
python3 - <<'PY'
# puts the app's files inside the install script
def here(path):
    text = open(path, encoding="utf-8").read()
    assert "\n'@" not in text, path
    return "Write-AppFile '%s' @'\n%s\n'@\n" % (path.split("/")[-1], text.rstrip())
files = ["../src/live.py", "../src/app.py", "../src/app.js", "../src/index.html", "../src/worlds.js", "../LICENSES.txt"]
script = open("install.head.ps1", encoding="utf-8").read().replace("##FILES##", "".join(map(here, files)))
import hashlib, os
maps = "\n".join(hashlib.sha256(open("../src/worlds/" + n, "rb").read()).hexdigest().upper() + " " + n for n in sorted(os.listdir("../src/worlds")))
# the commit that holds these pictures; change it when the pictures change
script = script.replace("##MAPS##", maps).replace("##COMMIT##", "f1946df6b8b1c1170e18d33dc420d5e24c9857aa")
open("install.ps1", "w", encoding="utf-8-sig", newline="\r\n").write(script)
PY
makensis -V2 -DOUT="$(cd .. && pwd)/LyricWallpaperSetup.exe" setup.nsi
echo "Built LyricWallpaperSetup.exe"
