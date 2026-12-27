"""Lyric Wallpaper: a small local app. Songs are turned into timed lyrics on this PC."""
import atexit, base64, difflib, hashlib, json, mimetypes, os, re, secrets, shutil, struct, subprocess, sys, tempfile, threading, time, traceback, unicodedata, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, unquote, urlencode, urlparse
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
DATA = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local/share") / "LyricWallpaper"
CACHE, LYRICS = DATA / "cache", Path.home() / "Music" / "Lyric Wallpaper"
TOKEN = secrets.token_urlsafe(24)
JOBS, LOCK, MODEL = {}, threading.Lock(), None
MAX_BYTES = 1_000_000_000


# ---------- speech to text
def add_gpu_libs():
    # helper programs installed with the app sit next to Python
    os.environ["PATH"] = f"{Path(sys.executable).parent}{os.pathsep}{os.environ['PATH']}"
    for d in (Path(sys.prefix) / "Lib/site-packages/nvidia").glob("*/bin"):
        os.environ["PATH"] = f"{d}{os.pathsep}{os.environ['PATH']}"
        if hasattr(os, "add_dll_directory"):
            os.add_dll_directory(str(d))


def has_gpu():
    try:
        import ctranslate2
        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        return False


def load_model(gpu=None):
    from faster_whisper import WhisperModel
    if gpu if gpu is not None else has_gpu():
        return WhisperModel("large-v3", device="cuda", compute_type="float16"), True
    return WhisperModel("large-v3-turbo", device="cpu", compute_type="int8"), False


def join_words(segs):
    words = []
    for s in segs:
        for w in s.words or []:
            t = re.sub(r"[<>\[\]\s]+", " ", w.word).strip()
            if not t:
                continue
            last = words[-1] if words else None
            # languages without spaces are heard in small pieces: put Latin words and loose marks back together
            if last and TIGHT.search(s.text) and not w.word[:1].isspace() and (LATIN.match(t) and LATIN.search(last[0][-1]) or not re.search(r"\w", t) or unicodedata.category(t[0])[0] == "M"):
                last[0], last[2] = last[0] + t, float(w.end)
            else:
                words.append([t, float(w.start), float(w.end)])
        words.append(None)
    return words


def listen(path, job):
    """Return [[word, start, end], ...] with None between phrases. path can also be sound already in memory."""
    global MODEL
    lang = song_language()
    for attempt in range(2):
        try:
            if MODEL is None:
                job["msg"] = "Loading the speech model. The first time can take a while."
                MODEL = load_model(False if attempt else None)
            job["msg"] = "Listening to the song"
            segs, info = MODEL[0].transcribe(path if hasattr(path, "dtype") else str(path), beam_size=5, language=None if lang == "auto" else lang, word_timestamps=True,
                                             language_detection_segments=5, language_detection_threshold=0.6,
                                             condition_on_previous_text=False, hallucination_silence_threshold=2)
            job["lang"] = info.language

            def told(segs):
                for g in segs:
                    job["progress"] = min(0.99, g.end / max(info.duration, 1))
                    yield g
            words = join_words(told(segs))
            return words
        except Exception:
            traceback.print_exc()
            if attempt or (MODEL and not MODEL[1]):
                raise
            MODEL = None  # graphics card failed: try once more on the processor
            job["msg"], job["progress"] = "Graphics card did not work, using the processor", 0


def loudness(sound, rate=16000):
    """How loud the voice range is in every tenth of a second, 0 to 100, compared with the rest of the same song."""
    import numpy as np
    hop, size = rate // 10, rate // 5
    n = max(1, (len(sound) - size) // hop + 1)
    if len(sound) < size:
        return []
    f = np.fft.rfftfreq(size, 1 / rate)
    keep = (f > 250) & (f < 3800)
    tilt = np.sqrt(f[keep] / 1000)  # upper voice carries effort: shouting is brighter, not just stronger
    win, out = np.hanning(size).astype("f4"), np.empty(n)
    for i in range(0, n, 256):
        rows = np.stack([sound[j * hop:j * hop + size] for j in range(i, min(i + 256, n))]) * win
        out[i:i + len(rows)] = np.sqrt((np.abs(np.fft.rfft(rows)[:, keep] * tilt) ** 2).mean(1))
    db = 20 * np.log10(out + 1e-6)
    live = db[db > db.max() - 45]
    lo, hi = np.percentile(live, 12), np.percentile(live, 98)
    return [int(v) for v in np.clip((db - lo) / max(hi - lo, 3), 0, 1) * 100]


# ---------- languages
LANGS = set("af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fo fr gl gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo yue zh".split())
# scripts written without spaces: Thai, Lao, Tibetan, Burmese, Khmer, Japanese and Chinese
TIGHT_SET = "\u0e00-\u0fff\u1000-\u109f\u1780-\u17ff\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uff9f\U00020000-\U0003ffff"
TIGHT, LATIN = re.compile(f"[{TIGHT_SET}]"), re.compile(r"[A-Za-z0-9\u00c0-\u024f'’-]")


def song_language():
    lang = prefs().get("lang", "en")
    return lang if lang in LANGS or lang == "auto" else "en"


def glue(words):
    """Join words, with a space only where the script uses one."""
    out = ""
    for w in words:
        out += w if not out or TIGHT.match(out[-1]) and TIGHT.match(w) else " " + w
    return out


def wide(text):
    return sum(2 if TIGHT.match(c) and unicodedata.category(c)[0] != "M" else 1 for c in text)


def pieces(line):
    """Split pasted text the way it is heard: by spaces, and by letter where there are no spaces."""
    out = []
    for word in line.split():
        if not TIGHT.search(word):
            out.append(word)
            continue
        for part in re.findall(f"[{TIGHT_SET}]|[^{TIGHT_SET}]+", word):
            if out and (unicodedata.category(part[0])[0] == "M" or not re.search(r"\w", part)):
                out[-1] += part
            else:
                out.append(part)
    return out


# ---------- lyrics files
def stamp(t):
    c = max(0, round(t * 100))
    return f"{c // 6000:02d}:{c // 100 % 60:02d}.{c % 100:02d}"


def to_lines(words):
    lines, cur = [], []
    for w in words:
        if cur and (w is None or w[1] - cur[-1][2] > 0.8 or wide(glue(x[0] for x in cur)) + wide(w[0]) > 42):
            lines.append(cur)
            cur = []
        if w:
            cur.append(w)
    return lines + ([cur] if cur else [])


def to_lrc(lines, title, lang=None):
    out = [f"[ti:{title}]"] + ([f"[la:{lang}]"] if lang else [])
    for ln in lines:
        text = ""
        for i, w in enumerate(ln):
            text += ("" if not i or TIGHT.match(ln[i - 1][0][-1]) and TIGHT.match(w[0]) else " ") + f"<{stamp(w[1])}>{w[0]}"
        out.append(f"[{stamp(ln[0][1])}]" + text)
    return "\n".join(out) + "\n"


def norm(w):
    return re.sub(r"[^\w]", "", unicodedata.normalize("NFKC", w).casefold())


def align(text, words):
    """Put the times that were heard onto the words the person pasted in."""
    rows = []
    for ln in text.splitlines():
        ln = pieces(re.sub(r"\[[^\]]*\]|<[^>]*>", " ", ln))
        if ln:
            rows.append(ln)
    want = [(r, w) for r, ln in enumerate(rows) for w in ln]
    heard = [w for w in words if w]
    if not want or not heard:
        raise ValueError("There were no words to match up.")
    a, b = [norm(w) for _, w in want], [norm(w[0]) for w in heard]
    memo = {}

    def sim(p, q):
        if p == q:
            return 2.0
        if (p, q) not in memo:
            memo[p, q] = 0.8 if p and q and difflib.SequenceMatcher(None, p, q).ratio() >= 0.6 else -1.2
        return memo[p, q]

    n, m, gap = len(a), len(b), -0.7
    prev, back = [j * gap for j in range(m + 1)], []
    for i in range(1, n + 1):
        row, bk = [i * gap], bytearray(m + 1)
        bk[0] = 1
        for j in range(1, m + 1):
            d, u, l = prev[j - 1] + sim(a[i - 1], b[j - 1]), prev[j] + gap, row[j - 1] + gap
            best = max(d, u, l)
            row.append(best)
            bk[j] = 0 if best == d else 1 if best == u else 2
        back.append(bk)
        prev = row
    times, i, j = [None] * n, n, m
    while i > 0 and j > 0:
        k = back[i - 1][j]
        if k == 0:
            if sim(a[i - 1], b[j - 1]) > 0:
                times[i - 1] = heard[j - 1][1]
            i, j = i - 1, j - 1
        elif k == 1:
            i -= 1
        else:
            j -= 1
    known = [i for i, t in enumerate(times) if t is not None]
    if len(known) < max(1, n * 0.15):
        raise ValueError("Those words don't look like this song.")
    for i in range(known[0]):
        times[i] = max(0.0, times[known[0]] - 0.3 * (known[0] - i))
    for p, q in zip(known, known[1:]):
        step = min(0.45, (times[q] - times[p]) / (q - p))
        for i in range(p + 1, q):
            # words that open a new line sit next to the word after them, not the one before
            same = want[i][0] == want[p][0]
            times[i] = times[p] + step * (i - p) if same else times[q] - step * (q - i)
    for i in range(known[-1] + 1, n):
        times[i] = times[known[-1]] + 0.35 * (i - known[-1])
    lines, last = [[] for _ in rows], 0.0
    for (r, w), t in zip(want, times):
        last = max(last, t)
        lines[r].append([w, last, last + 0.3])
    return lines


def safe(name):
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", name).strip(" .")[:120] or "Song"


def save_lrc(job):
    LYRICS.mkdir(parents=True, exist_ok=True)
    (LYRICS / (safe(job["name"]) + ".lrc")).write_text(job["lrc"], encoding="utf-8")
    (CACHE / (job["hash"] + ".json")).write_text(json.dumps({k: job[k] for k in ("words", "lrc", "env", "lang", "heard", "mine") if k in job}), encoding="utf-8")


# ---------- picture search
PICS = []  # only addresses that a search returned can be fetched through the app


def fetch(url, limit=15_000_000):
    if urlparse(url).scheme != "https":
        raise ValueError("Not a secure address.")
    with urlopen(Request(url, headers={"User-Agent": "LyricWallpaper/1.0 (personal desktop app)"}), timeout=12) as r:
        body = r.read(limit + 1)
        if len(body) > limit:
            raise ValueError("That picture is too big.")
        return body, r.headers.get_content_type()


def openverse(q):
    data = json.loads(fetch("https://api.openverse.org/v1/images/?" + urlencode({"q": q, "page_size": 12, "mature": "false"}))[0])
    return [{"small": x["thumbnail"], "big": x["thumbnail"], "title": x.get("title") or "", "by": x.get("creator") or ""}
            for x in data["results"] if x.get("thumbnail")]


def commons(q):
    data = json.loads(fetch("https://commons.wikimedia.org/w/api.php?" + urlencode({
        "action": "query", "format": "json", "generator": "search", "gsrsearch": q + " filetype:bitmap", "gsrnamespace": 6,
        "gsrlimit": 12, "prop": "imageinfo", "iiprop": "url", "iiurlwidth": 960}))[0])
    pages = sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 0))
    return [{"small": p["imageinfo"][0]["thumburl"], "big": p["imageinfo"][0]["thumburl"],
             "title": re.sub(r"^File:|\.\w+$", "", p["title"]), "by": "Wikimedia Commons"} for p in pages if p.get("imageinfo") and p["imageinfo"][0].get("thumburl")]


def wallpapers(q):
    """Wide, sharp, freely licensed pictures, each with its maker and license."""
    def open_ones():
        data = json.loads(fetch("https://api.openverse.org/v1/images/?" + urlencode({"q": q, "page_size": 20, "mature": "false"}))[0])
        return [{"small": x["thumbnail"], "big": x["url"], "title": x.get("title") or "", "by": f"{x.get('creator') or 'Unknown'}, CC {(x.get('license') or '').upper()} {x.get('license_version') or ''}".strip()}
                for x in data["results"] if x.get("thumbnail") and str(x.get("url")).startswith("https://") and (x.get("width") or 0) >= 1200 and (x.get("width") or 0) > (x.get("height") or 1) * 1.2]

    def commons_ones():
        data = json.loads(fetch("https://commons.wikimedia.org/w/api.php?" + urlencode({
            "action": "query", "format": "json", "generator": "search", "gsrsearch": q + " filetype:bitmap", "gsrnamespace": 6, "gsrlimit": 20,
            "prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiextmetadatafilter": "LicenseShortName|Artist", "iiurlwidth": 1920}))[0])
        out = []
        for p in sorted(data.get("query", {}).get("pages", {}).values(), key=lambda p: p.get("index", 0)):
            i = (p.get("imageinfo") or [{}])[0]
            if not i.get("thumburl") or i.get("width", 0) < 1200 or i["width"] <= i.get("height", 1) * 1.2:
                continue
            meta = i.get("extmetadata") or {}
            who = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", str(meta.get("Artist", {}).get("value", "")))).strip()[:80] or "Wikimedia Commons"
            out.append({"small": i["thumburl"], "big": i["thumburl"], "title": re.sub(r"^File:|\.\w+$", "", p["title"]), "by": f"{who}, {meta.get('LicenseShortName', {}).get('value', '')}".strip(", ")})
        return out
    return [open_ones, commons_ones]


def find_pictures(q, kind):
    sources = wallpapers(q) if kind == "wall" else [openverse, commons]
    found, failed = [], 0
    with ThreadPoolExecutor() as pool:
        for job in [pool.submit(f) if kind == "wall" else pool.submit(f, q) for f in sources]:
            try:
                found += job.result()
            except Exception:
                traceback.print_exc()
                failed += 1
    if failed == len(sources):
        raise ValueError("The picture search didn't answer. Check your internet and try again.")
    start = len(PICS)
    PICS.extend(found)
    return [{"n": start + i, "title": p["title"], "by": p["by"]} for i, p in enumerate(found)]


PREFS = threading.RLock()


def prefs(new=None):
    with PREFS:  # two settings can be saved at the same moment
        return read_prefs(new)


def read_prefs(new):
    f = DATA / "settings.json"
    try:
        now = json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        now = {}
    if new:
        now.update(new)
        f.write_text(json.dumps(now), encoding="utf-8")
    return now


# ---------- listen to my PC
LIVE = None


def lrc_words(lrc):
    out = []
    for ln in lrc.splitlines():
        for m, s, w in re.findall(r"<(\d+):(\d+(?:\.\d+)?)>([^<]+)", ln):
            t = int(m) * 60 + float(s)
            out.append([w.strip(), t, t + 0.3])
        out.append(None)
    return out


def live_find(title, artist, key):
    """Saved words for a song: learned earlier, fixed by hand, or made from an MP3 with the same title."""
    job = JOBS.get(key) or {"state": "done", "name": title, "by": artist, "hash": key, "words": [], "lrc": ""}
    JOBS[key] = job
    if not job["lrc"]:
        try:
            job.update(json.loads((CACHE / (key + ".json")).read_text(encoding="utf-8")))
        except (OSError, ValueError):
            for name in (title, re.sub(r"\s*[(\[].*?[)\]]", "", title), f"{artist} - {title}"):
                f = LYRICS / (safe(name) + ".lrc")
                if f.is_file():
                    job["lrc"] = f.read_text(encoding="utf-8", errors="replace")
                    job["words"] = lrc_words(job["lrc"])
                    break
    return job


# ---------- jobs
def run(job, path, again=False):
    try:
        with LOCK:
            job["path"], job["progress"] = path, 0
            with open(path, "rb") as f:
                job["hash"] = hashlib.file_digest(f, "sha256").hexdigest()[:24]
            saved = CACHE / (job["hash"] + ".json")
            if saved.exists() and not again:
                job.update(json.loads(saved.read_text(encoding="utf-8")))
            else:
                job["words"] = listen(path, job)
                lines = to_lines(job["words"])
                if not lines:
                    raise ValueError("No words were heard in that song.")
                job["lrc"] = to_lrc(lines, job["name"], job.get("lang"))
                save_lrc(job)
            if "env" not in job:
                try:
                    from faster_whisper.audio import decode_audio
                    job["env"] = loudness(decode_audio(str(path)))
                    save_lrc(job)
                except Exception:
                    traceback.print_exc()  # the words still work without it
            job["state"] = "done"
    except Exception as e:
        traceback.print_exc()
        text = re.sub(r"\x1b\[[0-9;]*m", "", str(e)).splitlines()
        job["msg"], job["state"] = (text[0][:300] if text else type(e).__name__), "error"


def new_job(name, **kw):
    jid = secrets.token_hex(8)
    JOBS[jid] = job = {"state": "work", "msg": "Waiting", "progress": 0, "name": name}
    threading.Thread(target=run, args=(job,), kwargs=kw, daemon=True).start()
    return jid


# ---------- local web server, reachable from this PC only
class Web(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def reply(self, body, kind="application/json", code=200, extra=()):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def allowed(self, q):
        port = self.server.server_address[1]
        key = self.headers.get("X-Key") or q.get("key", [""])[0]
        if self.headers.get("Host") == f"127.0.0.1:{port}" and secrets.compare_digest(key.encode(), TOKEN.encode()):
            return True
        self.close_connection = True
        self.reply({"error": "Not allowed"}, code=403)
        return False

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/app.js":
            return self.reply((HERE / "app.js").read_bytes(), "text/javascript; charset=utf-8")
        if u.path == "/worlds.js":
            return self.reply((HERE / "worlds.js").read_bytes(), "text/javascript; charset=utf-8")
        if m := re.fullmatch(r"/worlds/(\w+\.(?:jpg|png))", u.path):  # planet maps, nothing private
            f = HERE / "worlds" / m[1]
            return self.reply(f.read_bytes(), mimetypes.guess_type(f.name)[0]) if f.is_file() else self.reply({"error": "Not found"}, code=404)
        if not self.allowed(q):
            return
        job = JOBS.get(q.get("id", [""])[0])
        if u.path == "/":
            return self.reply((HERE / "index.html").read_bytes(), "text/html; charset=utf-8")
        if u.path == "/job" and job:
            return self.reply({k: job.get(k) for k in ("state", "msg", "progress", "name", "by", "lrc", "env", "lang")}
                              | {"cover": bool(job.get("hash")) and (CACHE / (job["hash"] + ".cover")).exists()})
        if u.path == "/prefs":
            return self.reply(prefs())
        if u.path == "/wall" and (DATA / "wallpaper.img").is_file():
            return self.reply((DATA / "wallpaper.img").read_bytes(), "image/jpeg")
        if u.path == "/bars":
            return self.bars()
        if u.path == "/live":
            return self.live()
        if u.path == "/livecover":
            from live import Live
            pic = Live.covers.get(q.get("id", [""])[0])
            return self.reply(pic, "image/png") if pic else self.reply({"error": "Not found"}, code=404)
        if u.path == "/cover" and job and (CACHE / (job["hash"] + ".cover")).exists():
            return self.reply((CACHE / (job["hash"] + ".cover")).read_bytes(), "image/png")
        try:
            if u.path == "/find":
                return self.reply(find_pictures(q["q"][0][:200], q.get("kind", [""])[0]))
            if u.path == "/pic":
                body, kind = fetch(PICS[int(q["n"][0])]["big" if "big" in q else "small"])
                if not re.fullmatch(r"image/(png|jpeg|webp|gif|avif)", kind):
                    raise ValueError("That was not a picture.")
                return self.reply(body, kind)
        except (LookupError, ValueError, OSError) as e:
            return self.reply({"error": str(e) if type(e) is ValueError else "That picture could not be loaded."}, code=502)
        if u.path == "/audio" and job and job.get("path"):
            return self.audio(Path(job["path"]))
        self.reply({"error": "Not found"}, code=404)

    def bars(self):
        """The sound bars while a video plays, about 30 times a second."""
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        gone = 0
        try:
            while gone < 60:
                hearing = HEARING
                gone = 0 if hearing else gone + 1
                self.wfile.write(b"data: " + json.dumps(hearing.bars() if hearing else [0] * 48).encode() + b"\n\n")
                time.sleep(0.033)
        except Exception:
            pass  # the page moved on

    def live(self):
        """Keep one connection open and send what is playing, plus the sound bars, about 30 times a second."""
        global LIVE
        from live import Live
        if LIVE:
            LIVE.stop.set()
        LIVE = mine = Live(live_find)
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            while True:
                d = mine.out.get(timeout=20)
                if d.get("song"):
                    d["song"]["saved"] = (CACHE / (d["song"]["id"] + ".cover")).exists()
                self.wfile.write(b"data: " + json.dumps(d).encode() + b"\n\n")
                if d.get("end"):
                    break
        except Exception:
            pass  # the page moved on
        finally:
            mine.stop.set()
            if LIVE is mine:
                LIVE = None

    def audio(self, path):
        size = path.stat().st_size
        a, b, code = 0, size - 1, 200
        m = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        if m and int(m[1]) < size:
            a, b, code = int(m[1]), min(int(m[2] or size - 1), size - 1), 206
        self.send_response(code)
        self.send_header("Content-Type", mimetypes.guess_type(path.name)[0] or "audio/mpeg")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(b - a + 1))
        if code == 206:
            self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
        self.end_headers()
        try:
            with open(path, "rb") as f:
                f.seek(a)
                left = b - a + 1
                while left > 0 and (part := f.read(min(65536, left))):
                    self.wfile.write(part)
                    left -= len(part)
        except OSError:
            self.close_connection = True

    def do_POST(self):
        u = urlparse(self.path)
        if not self.allowed(parse_qs(u.query)):
            return
        size = int(self.headers.get("Content-Length") or 0)
        if not 0 < size <= MAX_BYTES:
            self.close_connection = True
            return self.reply({"error": "That file is empty or too big."}, code=400)
        if u.path == "/song":
            name = unquote(self.headers.get("X-Name", "Song"))
            path = Path(tempfile.mkdtemp(dir=TMP)) / ("audio" + re.sub(r"[^.\w]", "", Path(name).suffix)[:8])
            with open(path, "wb") as f:
                while size > 0 and (part := self.rfile.read(min(1 << 20, size))):
                    f.write(part)
                    size -= len(part)
            return self.reply({"id": new_job(Path(name).stem, path=path)})
        try:
            if u.path == "/wall":
                if size > 30_000_000:
                    self.close_connection = True
                    raise ValueError("That picture is too big.")
                (DATA / "wallpaper.img").write_bytes(self.rfile.read(size))
                return self.reply({"ok": True})
            if u.path == "/cover":
                job = JOBS[parse_qs(u.query)["id"][0]]
                if size > 30_000_000:
                    self.close_connection = True
                    raise ValueError("That picture is too big.")
                (CACHE / (job["hash"] + ".cover")).write_bytes(self.rfile.read(size))
                return self.reply({"ok": True})
            data = json.loads(self.rfile.read(size))
            if u.path == "/prefs":
                new = {}
                if isinstance(data.get("mix"), list):
                    new["mix"] = [m for m in data["mix"][:60] if type(m) is int and 0 <= m < 99]
                if data.get("lang") in LANGS or data.get("lang") == "auto":
                    new["lang"] = data["lang"]
                if "by" in data:
                    new["by"] = str(data["by"])[:200]
                if "look" in data:
                    new["look"] = str(data["look"])[:20]
                if isinstance(data.get("ink"), dict):
                    new["ink"] = {k: data["ink"].get(k) for k in ("main", "pop", "freq", "loud") if isinstance(data["ink"].get(k), (str, int)) and len(str(data["ink"][k])) < 10}
                return self.reply(prefs(new))
            if u.path == "/control":
                if LIVE and data["do"] in ("toggle", "seek"):
                    LIVE.asks.put((data["do"], float(data.get("pos") or 0)))
                return self.reply({"ok": True})
            if u.path == "/again":
                job = JOBS[data["id"]]
                if job["state"] == "work":
                    raise ValueError("It is still listening.")
                if job.get("path") and Path(job["path"]).is_file():
                    job.update(state="work", msg="Waiting", progress=0)
                    threading.Thread(target=run, args=(job,), kwargs={"path": job["path"], "again": True}, daemon=True).start()
                    return self.reply({"id": data["id"]})
                if not job["hash"].startswith("yt-"):
                    raise ValueError("Open the song's file again, then try this.")
                for f in (LYRICS / (safe(job["name"]) + ".lrc"), CACHE / (job["hash"] + ".json")):
                    f.unlink(missing_ok=True)
                job.update(words=[], lrc="", heard=[], mine=False)
                return self.reply({"live": True})
            if u.path == "/fix":
                job = JOBS[data["id"]]
                text = str(data["text"])[:60000]
                if job["hash"].startswith("yt-") and job.get("heard") and not data.get("timed") and sum(b - a for a, b in job["heard"]) < (job.get("dur") or 0) * 0.85:
                    raise ValueError("Let the song play to the end once, so the app has heard all of it. Then fix the words.")
                if data.get("timed") or len(re.findall(r"(?m)^\s*\[\d+:\d+(?:\.\d+)?\]\s*\S", text)) >= 5:  # already timed
                    job["lrc"] = text
                else:
                    job["lrc"] = to_lrc(align(text, job["words"]), job["name"], job.get("lang"))
                job["mine"] = True
                save_lrc(job)
                return self.reply({"lrc": job["lrc"]})
        except (LookupError, TypeError, ValueError) as e:
            return self.reply({"error": str(e) if isinstance(e, ValueError) else "Add a song first."}, code=400)
        self.reply({"error": "Not found"}, code=404)


# ---------- icon and window
def make_icon(path):
    """Draw the icon at the sizes Windows uses, smoothed, as plain 32-bit bitmaps."""
    bars = (0.28, 0.53, 0.75, 0.44, 0.63)

    def dot(u, v):
        ex, ey = max(abs(u - 0.5) - 0.28, 0), max(abs(v - 0.5) - 0.28, 0)
        if ex * ex + ey * ey > 0.22 ** 2:
            return None
        i, o = divmod((u - 0.14) / 0.156, 1)
        if 0 <= i < 5 and o < 0.62 and abs(v - 0.5) < bars[int(i)] / 2:
            return 255, 196, 214
        return 58 + 64 * v, 4 + 8 * v, 40 + 32 * v

    images = []
    for n in (16, 32, 48, 64):
        rows = bytearray()
        for y in reversed(range(n)):
            for x in range(n):
                hits = [c for j in range(4) for i in range(4) if (c := dot((x + (i + 0.5) / 4) / n, (y + (j + 0.5) / 4) / n))]
                r, g, b = (sum(c[k] for c in hits) / len(hits) for k in range(3)) if hits else (0, 0, 0)
                rows += bytes((round(b), round(g), round(r), round(len(hits) * 255 / 16)))
        mask = bytes((n + 31) // 32 * 4 * n)
        images.append((n, struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, len(rows) + len(mask), 0, 0, 0, 0) + rows + mask))
    head, body = struct.pack("<HHH", 0, 1, len(images)), b""
    for n, data in images:
        head += struct.pack("<BBBBHHII", n, n, 0, 0, 1, 32, len(data), 6 + 16 * len(images) + len(body))
        body += data
    Path(path).write_bytes(head + body)


def already_open():
    """True if the app is running already; its window is brought to the front."""
    if os.name != "nt":
        return False
    import ctypes
    k, u = ctypes.WinDLL("kernel32", use_last_error=True), ctypes.windll.user32
    already_open.lock = k.CreateMutexW(None, False, "LyricWallpaperRunning")
    if ctypes.get_last_error() != 183:
        return False
    to_front()
    return True


def to_front():
    if os.name == "nt":
        import ctypes
        u = ctypes.windll.user32
        u.FindWindowW.restype = ctypes.c_void_p
        if w := u.FindWindowW(None, "Lyric Wallpaper"):
            if u.IsIconic(ctypes.c_void_p(w)):
                u.ShowWindow(ctypes.c_void_p(w), 9)
            u.SetForegroundWindow(ctypes.c_void_p(w))


# the largest picture that is on screen right now
BIG_PICTURE = """(()=>{let best='',size=0;for(const i of document.images){const r=i.getBoundingClientRect(),
w=Math.min(r.right,innerWidth)-Math.max(r.left,0),h=Math.min(r.bottom,innerHeight)-Math.max(r.top,0);
if(w>90&&h>90&&w*h>size&&i.naturalWidth>90){size=w*h;best=i.currentSrc||i.src}}return best})()"""


class Pane:
    """A web page shown inside the app's own window: a second Windows web view laid over the area the page marks out.
    It has no link to the app at all. The app reads from it only when a button is pressed."""

    def __init__(self, form, tell_url, failed):
        from System.Drawing import Color
        from webview.platforms.edgechromium import WebView2
        self.form, self.tell_url, self.failed, self.next, self.ready = form, tell_url, failed, None, False
        self.ctl = WebView2()
        self.ctl.Visible = False
        self.ctl.DefaultBackgroundColor = Color.White
        form.Controls.Add(self.ctl)
        self.ctl.CoreWebView2InitializationCompleted += self.on_ready
        self.ctl.NavigationCompleted += self.on_done
        self.ctl.EnsureCoreWebView2Async(form.browser.webview.CoreWebView2.Environment)

    def on_ready(self, sender, args):
        if not args.IsSuccess:
            print("The web panel could not start:", args.InitializationException)
            return threading.Thread(target=self.failed, daemon=True).start()
        self.ready = True
        core = self.ctl.CoreWebView2
        core.NewWindowRequested += self.on_new
        core.Settings.AreDevToolsEnabled = False
        if self.next:
            core.Navigate(self.next)

    def on_new(self, sender, args):  # links that ask for a new window stay in the panel
        args.Handled = True
        if str(args.Uri).startswith(("http://", "https://")):
            self.ctl.CoreWebView2.Navigate(str(args.Uri))

    def on_done(self, sender, args):
        threading.Thread(target=self.tell_url, args=(str(self.ctl.Source),), daemon=True).start()

    def ui(self, fn):
        from System import Action
        self.form.Invoke(Action(fn))

    def go(self, url):
        def do():
            self.next = url
            if self.ready:
                self.ctl.CoreWebView2.Navigate(url)
        self.ui(do)

    def show(self, rect):
        def do():
            from System.Drawing import Rectangle
            self.ctl.Bounds = Rectangle(*rect)
            self.ctl.Visible = True
            self.ctl.BringToFront()
        self.ui(do)

    def hide(self):
        def do():
            self.ctl.Visible = False
            self.form.browser.webview.Focus()
        self.ui(do)

    def zoom(self, size):
        def do():
            self.ctl.ZoomFactor = float(size)
        self.ui(do)

    def nav(self, step):
        def do():
            if step < 0 and self.ctl.CanGoBack:
                self.ctl.GoBack()
            elif step > 0 and self.ctl.CanGoForward:
                self.ctl.GoForward()
        self.ui(do)

    def run_js(self, js):
        if not self.ready:
            return None
        from System import Action, String
        from System.Threading.Tasks import Task
        done, box = threading.Event(), [None]

        def finished(task):
            try:
                box[0] = json.loads(task.Result)
            except Exception:
                pass
            done.set()

        def do():
            self.ctl.ExecuteScriptAsync(js).ContinueWith(Action[Task[String]](finished), self.form.browser.syncContextTaskScheduler)
        self.ui(do)
        done.wait(6)
        return box[0]

    def url(self):
        box = [""]

        def do():
            box[0] = str(self.ctl.Source or "")
        self.ui(do)
        return box[0]


class WebSearch:
    """Web search inside the app, or in a second window on a PC where that does not work."""

    def __init__(self, webview, main):
        self.webview, self.main, self.win, self.pane, self.no_pane, self.last = webview, main, None, None, False, ""

    def open(self, q, rect=None):
        q = str(q).strip()[:300]
        self.last = url = q if re.match(r"https?://", q) else "https://www.google.com/search?" + urlencode({"q": q})
        if not self.no_pane and rect:
            try:
                rect = self.clean(rect)
                if not self.pane:
                    from System import Action

                    def make():
                        self.pane = Pane(self.main.native, lambda u: self.main.run_js(f"paneUrl({json.dumps(u)})"), self.give_up)
                    self.main.native.Invoke(Action(make))
                self.pane.go(url)
                self.pane.show(rect)
                return "pane"
            except Exception:
                traceback.print_exc()
                self.no_pane, self.pane = True, None
        self.window(url)
        return "window"

    @staticmethod
    def clean(rect):
        x, y, w, h = (int(v) for v in rect)
        return max(x, 0), max(y, 0), min(max(w, 1), 16000), min(max(h, 1), 16000)

    def give_up(self):
        """Windows could not start the panel: use a window from now on."""
        self.no_pane, self.pane = True, None
        self.main.run_js("document.getElementById('pane').hidden=true")
        self.window(self.last)

    def place(self, rect):
        if self.pane:
            self.pane.show(self.clean(rect))

    def hide(self):
        if self.pane:
            self.pane.run_js("document.querySelectorAll('video,audio').forEach(v=>v.pause())")
            self.pane.hide()

    def nav(self, step):
        if self.pane:
            self.pane.nav(step)

    def window(self, url):
        if self.win:
            return self.win.load_url(url)
        from webview.menu import MenuAction
        self.win = self.webview.create_window("Web search", url, width=1000, height=760, min_size=(480, 400), text_select=True, menu=[
            MenuAction("< Back", lambda: self.win.run_js("history.back()")),
            MenuAction("Use selected lyrics", self.lyrics), MenuAction("Use picture", self.picture)])
        self.win.events.closed += self.gone

    def gone(self):
        self.win = None

    def close(self):
        if self.win:
            self.win.destroy()

    def page(self, js):
        view = self.pane or self.win
        return view.run_js(js) if view else None

    def tell(self, text):
        if self.pane:
            self.main.run_js(f"paneNote({json.dumps(text)})")
        elif self.win:
            self.win.run_js("setTimeout(()=>alert(" + json.dumps(text) + "))")

    def send(self, name, value):
        if self.pane:
            self.hide()
        self.main.run_js(f"{name}({json.dumps(value)})")
        if not self.pane:
            to_front()

    def lyrics(self):
        text = self.page("String(getSelection())") or ""
        if len(text.split()) < 5:
            return self.tell("Drag over the lyrics to highlight them first.")
        self.send("useLyrics", text[:60000])

    def picture(self):
        src = self.page(BIG_PICTURE) or ""
        try:
            if src.startswith("https://"):
                body, kind = fetch(src)
                src = f"data:{kind};base64," + base64.b64encode(body).decode()
            if not re.match(r"data:image/(png|jpeg|webp|gif|avif);base64,", src):
                raise ValueError
        except (OSError, ValueError):
            return self.tell("That picture could not be used. Click a picture to make it bigger, or try another one.")
        self.send("useCover", src)

    def video(self):
        """Play the open YouTube video small, in YouTube's own player. The app only asks the page how far along it is."""
        info = self.pane.run_js(VIDEO) if self.pane else None
        if not info:
            return self.tell("Open a YouTube video first, then click Play video.")
        title = re.sub(r"^\(\d+\)\s*|\s*- YouTube$", "", str(info["title"])).strip()
        title = re.sub(r"\s*[(\[][^)\]]*(official|lyric|audio|video|visuali[sz]er|remaster|hd|4k)[^)\]]*[)\]]", "", title, flags=re.I).strip()[:200] or "Video"
        by = re.sub(r"\s*- Topic$|VEVO$", "", str(info["by"] or "")).strip()[:120]
        key = "yt-" + info["id"]
        job = live_find(title, by, key)
        self.quiet()
        self.hearing = start_hearing(job, info["dur"] or 0, lambda d: self.main.run_js("heardWords(" + json.dumps(d) + ")"))
        self.main.run_js("watchVideo(" + json.dumps({"id": info["id"], "key": key, "title": title, "by": by, "dur": info["dur"] or 0,
                                                     "lrc": job["lrc"], "listening": self.hearing.writing, "share": min(100, round(self.hearing.share() * 100)), "from": self.hearing.gap(), "saved": (CACHE / (key + ".cover")).exists()}) + ")")

    def playing(self):
        now = self.pane.run_js(PLAYING) if self.pane else None
        if now and self.hearing:
            self.hearing.tell(now["pos"], now["playing"] and not now["ad"])
        return now

    hearing = None

    def quiet(self):
        """Stop listening and keep the words heard so far."""
        if self.hearing:
            self.hearing.stop.set()
            self.hearing.threads[0].join(4)  # the sound is closed before anything opens it again
            self.hearing = None
            globals()["HEARING"] = None

    def control(self, what, pos=0):
        if self.pane and what in ("toggle", "play", "pause", "seek", "soft", "loud"):
            act = {"toggle": "v.paused?v.play():v.pause()", "play": "v.play()", "pause": "v.pause()", "seek": f"v.currentTime={max(0.0, float(pos))}",
                   # quiet while it learns a song, then back to how loud it was
                   "soft": "if(!v.dataset.was)v.dataset.was=v.volume+(v.muted?'m':'');v.muted=false;v.volume=.12",
                   "loud": "if(v.dataset.was){v.volume=parseFloat(v.dataset.was);v.muted=v.dataset.was.endsWith('m');delete v.dataset.was}"}[what]
            # adverts are left alone
            self.pane.run_js("(()=>{const v=document.querySelector('video');if(v&&!document.querySelector('.ad-showing')){" + act + "}})()")

    def tuck(self):
        """Put the video away while it keeps playing, like a browser tab in the background."""
        if self.pane:
            self.pane.hide()

    def zoom(self, size):
        if size >= 1:
            self.quiet()
        if self.pane:
            self.pane.zoom(min(1.0, max(0.25, float(size))))
            if size < 1:
                self.pane.run_js("scrollTo(0,0)")


VIDEO_ID = "/(^|\\.)youtube\\.com$/.test(location.hostname)&&((location.pathname==='/watch'&&new URLSearchParams(location.search).get('v')||'').match(/^[\\w-]{11}$/)||[])[0]"
VIDEO = ("(()=>{const id=" + VIDEO_ID + ",v=document.querySelector('video');if(!id||!v)return null;"
         "const c=document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a');"
         "return{id,title:document.title,by:c?c.textContent.trim():'',dur:isFinite(v.duration)?v.duration:0}})()")
PLAYING = ("(()=>{const id=" + VIDEO_ID + ",v=document.querySelector('video');if(!id||!v)return null;"
           "return{id,pos:v.currentTime,dur:isFinite(v.duration)?v.duration:0,playing:!v.paused&&!v.ended&&v.readyState>2,ad:!!document.querySelector('.ad-showing')}})()")


HEARING = None  # what is listening to the video right now


def hear_words(sound, start, job):
    """One short piece of sound to words. Works like listen(), for a few seconds at a time."""
    global MODEL
    with LOCK:
        if MODEL is None:
            MODEL = load_model()
        for attempt in range(2):
            try:
                lang = song_language()
                if lang == "auto":
                    lang = job.get("lang") or "auto"  # once it is sure, it stops guessing
                segs, info = MODEL[0].transcribe(sound, beam_size=5 if MODEL[1] else 1, language=None if lang == "auto" else lang, word_timestamps=True,
                                                 condition_on_previous_text=False, hallucination_silence_threshold=2)
                segs = list(segs)
                break
            except Exception:
                if attempt or not MODEL[1]:
                    raise
                traceback.print_exc()
                MODEL = load_model(False)  # graphics card failed: use the processor
    if info.language_probability > 0.7:
        job["lang"] = info.language
    # music without singing makes the model guess: leave out what it was unsure of
    segs = [s for s in segs if s.avg_logprob > (-0.4 if s.no_speech_prob > 0.6 else -1.0)]
    return [[w, a + start, b + start] for w, a, b in filter(None, join_words(segs))]


def start_hearing(job, dur, tell):
    """Live captions for the video, unless its words are already there."""
    job["dur"] = dur
    known = job.get("mine") or job["lrc"] and not job.get("heard") or job.get("heard") and dur and sum(b - a for a, b in job["heard"]) > dur * 0.95
    from hear import Hear
    global HEARING
    saved = [time.monotonic()]

    def show(words, until, late, note):
        if job.get("mine"):
            return
        job["words"], job["heard"] = words, hearing.ranges
        lines = to_lines(words)
        job["lrc"] = to_lrc(lines, job["name"], job.get("lang")) if lines else ""
        if lines and time.monotonic() - saved[0] > 10:
            saved[0] = time.monotonic()
            save_lrc(job)
        tell({"id": job["hash"], "lrc": job["lrc"], "until": until, "late": round(late, 1), "note": note, "share": round(hearing.share() * 100)})

    hearing = Hear(lambda sound, start: hear_words(sound, start, job), show, job["words"], job.get("heard") or [], dur, writing=not known)
    HEARING = hearing
    hearing.go()
    if known:  # only the moving bars need the sound
        return hearing
    threading.Thread(target=lambda: (hearing.threads[1].join(), job["lrc"] and not job.get("mine") and save_lrc(job)), daemon=True).start()
    return hearing



def app_window(url):
    """The app's own window. Raises if the window library or Windows' web engine is missing."""
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = "--autoplay-policy=no-user-gesture-required"
    import webview
    if os.name == "nt" and Path(sys.executable).stem.lower() != "lyricwallpaper":  # started by plain Python
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("LyricWallpaper.App")

    webview.settings["ALLOW_DOWNLOADS"] = True  # asks where to save, for .lrc files and pictures
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = False

    class Api:
        def full(self):
            win.toggle_fullscreen()

        def search(self, q, rect=None):
            return web.open(q, rect)

        def place(self, rect):
            web.place(rect)

        def hide(self):
            web.hide()

        def nav(self, step):
            web.nav(step)

        def use(self, what):
            {"lyrics": web.lyrics, "picture": web.picture, "video": web.video}[what]()

        def playing(self):
            return web.playing()

        def control(self, what, pos=0):
            web.control(what, pos)

        def zoom(self, size):
            web.zoom(size)

        def tuck(self):
            web.tuck()

    win = webview.create_window("Lyric Wallpaper", url, js_api=Api(), width=1280, height=760,
                                min_size=(480, 400), background_color="#0B0410")
    win.events.shown += lambda: opened.append(True)
    web = WebSearch(webview, win)
    win.events.closed += web.close
    webview.start(icon=str(HERE / "app.ico"))


opened = []


def open_window(url):
    try:
        return app_window(url)
    except Exception:
        traceback.print_exc()
        if opened:  # it was open and then closed badly, so don't open a second one
            return
    # backup: a plain Edge window
    for base in ("ProgramFiles(x86)", "ProgramFiles"):
        edge = Path(os.environ.get(base, "")) / "Microsoft/Edge/Application/msedge.exe"
        if edge.exists():
            profile = tempfile.mkdtemp(dir=TMP)
            began = time.monotonic()
            subprocess.run([str(edge), f"--app={url}", f"--user-data-dir={profile}", "--no-first-run",
                            "--no-default-browser-check", "--disable-background-mode", "--autoplay-policy=no-user-gesture-required", "--window-size=1280,760"])
            if time.monotonic() - began < 2:  # Edge handed off to another process: keep serving it
                threading.Event().wait()
            return
    webbrowser.open(url)
    threading.Event().wait()


def main():
    global TMP
    add_gpu_libs()
    if "--icon" in sys.argv:
        return make_icon(sys.argv[-1])
    if "--get-model" in sys.argv:
        try:
            gpu = load_model()[1]
        except Exception as e:
            print("Graphics card setup failed, using the processor:", e)
            gpu = load_model(False)[1]
        return print("Speech model ready on the", "graphics card." if gpu else "processor.")
    if "--serve" not in sys.argv and already_open():
        return
    CACHE.mkdir(parents=True, exist_ok=True)
    if sys.stdout is None or "--log" in sys.argv:  # pythonw has no console
        for name in ("log", "crash"):  # keep the ones from last time, in case it stopped by itself
            try:
                (DATA / f"{name}.txt").replace(DATA / f"{name}-last.txt")
            except OSError:
                pass
        sys.stdout = sys.stderr = open(DATA / "log.txt", "w", encoding="utf-8", buffering=1)
        try:
            import faulthandler
            faulthandler.enable(open(DATA / "crash.txt", "w"))
        except Exception:
            traceback.print_exc()
    TMP = tempfile.mkdtemp(prefix="lyricwallpaper-")
    atexit.register(shutil.rmtree, TMP, ignore_errors=True)
    web = ThreadingHTTPServer(("127.0.0.1", 0), Web)
    web.daemon_threads = True
    url = f"http://127.0.0.1:{web.server_address[1]}/?key={TOKEN}"
    if "--serve" in sys.argv:
        print(url, flush=True)
        return web.serve_forever()
    threading.Thread(target=web.serve_forever, daemon=True).start()
    open_window(url)


if __name__ == "__main__":
    main()
