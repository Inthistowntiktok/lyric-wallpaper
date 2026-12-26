"""Second half of the setup. The setup window runs this with the app's own copy of Python and shows what it prints."""
import hashlib
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path
from urllib.request import urlopen

APP = Path(sys.argv[1])
PYTHON_FILE, PYTHON_HASH = Path(sys.argv[2]), sys.argv[3]
VENV = APP / "venv"
PY = VENV / "Scripts" / "python.exe"
HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
LOG = open(APP / "install.log", "w", encoding="utf-8", errors="replace")
# the commit that holds these pictures; change it when the pictures change
MAPS = "https://raw.githubusercontent.com/Inthistowntiktok/lyric-wallpaper/##COMMIT##/src/worlds/"


def say(text):
    print(text, flush=True)
    LOG.write(text + "\n")
    LOG.flush()


def run(args, show=True):
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "HF_HUB_DISABLE_PROGRESS_BARS": "1", "PIP_DISABLE_PIP_VERSION_CHECK": "1"}
    p = subprocess.Popen([str(a) for a in args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                         text=True, encoding="utf-8", errors="replace", creationflags=HIDDEN, env=env)
    for line in p.stdout:
        LOG.write(line)
        line = line.strip()
        if show and line.startswith(("Downloading", "Installing", "ERROR")):
            print("   " + line[:110], flush=True)
    LOG.flush()
    if p.wait():
        raise RuntimeError(f"A step stopped with code {p.returncode}.")


def pip(*names):
    for attempt in range(3):
        try:
            return run([PY, "-m", "pip", "install", "--progress-bar", "off", "--no-input", "--only-binary", ":all:", *names])
        except RuntimeError:
            if attempt == 2:
                raise
            say("   Trying that again")
            time.sleep(3)


def size(folder):
    return sum(f.stat().st_size for f in folder.rglob("*") if f.is_file() and not f.is_symlink()) if folder.exists() else 0


def pictures():
    folder = APP / "worlds"
    folder.mkdir(exist_ok=True)
    for line in (Path(__file__).parent / "pictures.txt").read_text().splitlines():
        want, name = line.split(" ", 1)
        file = folder / name
        for attempt in range(5):
            if file.is_file() and hashlib.sha256(file.read_bytes()).hexdigest() == want:
                break
            if attempt == 4:
                raise RuntimeError(f"The picture {name} could not be downloaded.")
            try:
                file.write_bytes(urlopen(MAPS + name, timeout=60).read())
            except OSError:
                time.sleep(2 * attempt + 1)


def model():
    folder = Path(os.environ.get("HF_HOME") or Path.home() / ".cache" / "huggingface")
    before, done = size(folder), threading.Event()

    def watch():
        last = 0
        while not done.wait(5):
            try:
                now = (size(folder) - before) // 1_000_000
            except OSError:
                continue
            if now > last + 40:
                last = now
                print(f"   {now} MB downloaded", flush=True)
    threading.Thread(target=watch, daemon=True).start()
    try:
        run([PY, APP / "app.py", "--get-model"], show=False)
    finally:
        done.set()


def main():
    if PYTHON_FILE.is_file() and hashlib.sha256(PYTHON_FILE.read_bytes()).hexdigest() != PYTHON_HASH:
        raise RuntimeError("The Python download was damaged.")
    free = shutil.disk_usage(APP).free / 1e9
    if free < 9:
        raise RuntimeError(f"This needs about 10 GB free. You have {free:.1f} GB.")
    say("Step 1 of 5: Planet pictures (40 MB)")
    pictures()
    say("Step 2 of 5: Speech tools (about 300 MB)")
    cfg = VENV / "pyvenv.cfg"
    ours = cfg.is_file() and str(Path(sys.executable).parent).lower() in cfg.read_text(encoding="utf-8", errors="replace").lower()
    if not ours or not PY.is_file():
        run([sys.executable, "-m", "venv", "--clear", VENV])
    pip(next(Path(__file__).parent.glob("proxy_tools-*.whl")))  # not offered ready-made on PyPI
    pip("faster-whisper==1.2.1", "ctranslate2==4.9.5", "av==16.1.0", "pywebview==6.2.1")
    pip("PyAudioWPatch", "winrt-runtime>=4,<5", "winrt-Windows.Media.Control", "winrt-Windows.Storage.Streams",
        "winrt-Windows.Foundation", "winrt-Windows.Foundation.Collections")
    system = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
    if not (system / "msvcp140.dll").is_file():
        pip("msvc-runtime")
    if (system / "nvidia-smi.exe").is_file() or shutil.which("nvidia-smi"):
        say("Step 3 of 5: Graphics card support (about 1.3 GB)")
        pip("nvidia-cublas-cu12", "nvidia-cudnn-cu12==9.*")
    else:
        say("Step 3 of 5: No NVIDIA graphics card, so this one is skipped")
    say("Step 4 of 5: Speech model (up to about 3 GB). This is the long one.")
    model()
    say("Step 5 of 5: Finishing")
    (VENV / "Scripts" / "LyricWallpaper.exe").write_bytes((Path(__file__).parent / "LyricWallpaper.exe").read_bytes())
    run([PY, APP / "app.py", "--icon", APP / "app.ico"])
    say("Everything is installed.")


try:
    main()
except Exception as e:
    say(f"Setup could not finish: {e}")
    sys.exit(1)
