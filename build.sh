#!/bin/sh
# Builds LyricWallpaperSetup.exe on Linux.
# Needs: python3 with pip, nsis, and gcc-mingw-w64-x86-64 (Debian and Ubuntu package names).
set -e
cd "$(dirname "$0")/setup"
mkdir -p build
x86_64-w64-mingw32-windres launcher.rc -O coff -o build/launcher.res
x86_64-w64-mingw32-gcc -O2 -s -municode -mwindows launcher.c build/launcher.res -o build/LyricWallpaper.exe
python3 -m pip wheel -q --no-deps -w build proxy_tools==0.1.0
python3 - <<'PY'
import hashlib, os
maps = "../src/worlds/"
open("build/pictures.txt", "w").write("\n".join(hashlib.sha256(open(maps + n, "rb").read()).hexdigest() + " " + n for n in sorted(os.listdir(maps))))
# the commit that holds these pictures; change it when the pictures change
open("build/install.py", "w").write(open("install.py").read().replace("##COMMIT##", "f1946df6b8b1c1170e18d33dc420d5e24c9857aa"))
PY
makensis -V2 ${EXTRA:-} -DOUT="$(cd .. && pwd)/LyricWallpaperSetup.exe" setup.nsi
echo "Built LyricWallpaperSetup.exe"
