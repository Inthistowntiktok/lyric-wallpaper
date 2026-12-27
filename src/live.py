"""Listen to my PC: follow whatever is playing in any app, and show words the person has added for it.
The sound is only measured to move the bars. It is never recorded, saved, sent or given to the speech model."""
import datetime, hashlib, queue, threading, time, traceback
import numpy as np

RATE = 16000


class Player:
    """What Windows says is playing (any app that shows up in the volume flyout)."""

    def __init__(self):
        from winrt.runtime import init_apartment, ApartmentType
        from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager as Manager
        try:
            init_apartment(ApartmentType.MULTI_THREADED)
        except Exception:
            pass  # this thread was set up already
        self.manager, self.session = Manager.request_async().get(), None

    def pick(self):
        found = [s for s in self.manager.get_sessions() if "lyricwallpaper" not in s.source_app_user_model_id.lower()]
        playing = [s for s in found if int(s.get_playback_info().playback_status) == 4]
        now = self.manager.get_current_session()
        name = now.source_app_user_model_id if now else ""
        for group in (playing, found):
            for s in group:
                if s.source_app_user_model_id == name:
                    return s
            if group:
                return group[0]
        return None

    def now(self):
        self.session = s = self.pick()
        if not s:
            return None
        info, line = s.try_get_media_properties_async().get(), s.get_timeline_properties()
        if not info or not info.title:
            return None
        playing = int(s.get_playback_info().playback_status) == 4
        pos, length = line.position.total_seconds(), (line.end_time - line.start_time).total_seconds()
        if playing and length > 0 and line.last_updated_time.year > 2000:
            pos += max(0.0, (datetime.datetime.now(datetime.timezone.utc) - line.last_updated_time).total_seconds())
        return {"title": info.title, "artist": info.artist or "", "pos": min(pos, length) if length > 0 else None,
                "dur": length if length > 0 else 0, "playing": playing, "art": info.thumbnail}

    @staticmethod
    def picture(ref):
        from winrt.windows.storage.streams import DataReader
        stream = ref.open_read_async().get()
        size = int(stream.size)
        if not 0 < size < 20_000_000:
            return None
        reader = DataReader(stream.get_input_stream_at(0))
        reader.load_async(size).get()
        data = bytearray(size)
        reader.read_bytes(data)
        return bytes(data)

    def control(self, what, pos=0.0):
        if s := self.session:
            if what == "toggle":
                s.try_toggle_play_pause_async().get()
            elif what == "seek":
                s.try_change_playback_position_async(int(max(pos, 0) * 10_000_000)).get()


SOUND = threading.RLock()  # the sound library crashes if two threads open or close it at the same moment


class Ear:
    """The sound going to the speakers, as 16 kHz mono blocks."""

    def __init__(self):
        import av
        import pyaudiowpatch as pa
        with SOUND:
            self.open(av, pa)

    def open(self, av, pa):
        self.blocks, self.av, self.pa = queue.Queue(maxsize=400), av, pa.PyAudio()
        dev = self.pa.get_default_wasapi_loopback()
        self.name, self.rate, self.ch = dev["name"], int(dev["defaultSampleRate"]), max(int(dev["maxInputChannels"]), 1)
        self.resample = av.AudioResampler(format="flt", layout="mono", rate=RATE)

        def heard(data, count, times, status):
            try:
                self.blocks.put_nowait((time.monotonic(), data))
            except queue.Full:
                pass
            return None, pa.paContinue
        self.stream = self.pa.open(format=pa.paFloat32, channels=self.ch, rate=self.rate, input=True, input_device_index=dev["index"],
                                   frames_per_buffer=1024, stream_callback=heard)

    def read(self):
        out = []
        while True:
            try:
                at, data = self.blocks.get_nowait()
            except queue.Empty:
                return out
            x = np.frombuffer(data, np.float32).reshape(-1, self.ch).mean(1, keepdims=True).T.copy()
            f = self.av.AudioFrame.from_ndarray(x, format="flt", layout="mono")
            f.sample_rate = self.rate
            for g in self.resample.resample(f):
                out.append((at, g.to_ndarray().ravel()))

    def moved(self):
        """True when Windows switched to other speakers or headphones."""
        try:
            with SOUND:
                return self.pa.get_default_wasapi_loopback()["name"] != self.name
        except Exception:
            return False

    def close(self):
        with SOUND:
            for step in (self.stream.stop_stream, self.stream.close, self.pa.terminate):
                try:
                    step()
                except Exception:
                    pass


def key_of(title, artist):
    return "live" + hashlib.sha256(f"{title}\n{artist}".lower().encode()).hexdigest()[:20]


EDGES = np.geomspace(45, 7000, 49) / RATE * 1024


def bands(x):
    a = np.abs(np.fft.rfft(x * np.hanning(1024)))
    v = np.array([a[int(EDGES[i]):max(int(EDGES[i]) + 1, int(EDGES[i + 1]))].max() for i in range(48)])
    v = np.log1p(v * np.linspace(1, 3.2, 48)) / 4.2
    return [int(q) for q in np.clip((v - 0.12) / 0.88, 0, 1) ** 1.3 * 100]


class Live:
    """Runs while a page is listening. find(title, artist, key) comes from the app."""

    def __init__(self, find, player=Player, ear=Ear):
        self.find, self.make_player, self.make_ear = find, player, ear
        self.out, self.stop, self.asks = queue.Queue(maxsize=200), threading.Event(), queue.Queue()
        self.fresh, self.ear = threading.Event(), None
        threading.Thread(target=self.run, daemon=True).start()

    def say(self, **k):
        try:
            self.out.put_nowait(k)
        except queue.Full:
            pass

    def run(self):
        ear = player = None
        try:
            player = self.make_player()
            ear = self.make_ear()
            self.loop(player, ear)
        except ModuleNotFoundError:
            traceback.print_exc()
            self.say(err="This needs the newest setup. Run LyricWallpaperSetup once, then try again.")
        except Exception as e:
            traceback.print_exc()
            self.say(err=f"Listening could not start: {str(e)[:160] or type(e).__name__}")
        finally:
            if self.ear or ear:
                (self.ear or ear).close()
            self.say(end=True)

    def loop(self, player, ear):
        self.ear, key, state, song = ear, None, None, None
        last = np.zeros(1024, np.float32)
        polled = moved = heard = since = 0.0
        tries = 0
        clock, clock_at = 0.0, time.monotonic()  # our own count, for players that report no position
        while not self.stop.is_set():
            tick = time.monotonic()
            while not self.asks.empty():
                what, pos = self.asks.get()
                try:
                    player.control(what, pos)
                except Exception:
                    traceback.print_exc()
                if what == "seek":
                    clock, clock_at = pos, tick
                polled = 0
            if tick - polled > 0.4:
                polled = tick
                try:
                    song = player.now()
                except Exception:
                    traceback.print_exc()
                    song = None
                new = key_of(song["title"], song["artist"]) if song else None
                if song:
                    if new != key:
                        clock, clock_at = 0.0, tick
                    if song["pos"] is None:
                        clock += (tick - clock_at) * (1 if state and state["playing"] else 0)
                        clock_at, song["pos"] = tick, clock
                    song["at"] = tick
                changed = new != key
                if changed or self.fresh.is_set():
                    self.fresh.clear()
                    if changed:
                        key = new
                    info = self.find(song["title"], song["artist"], key) if song else None
                    self.say(song=None if not song else {"id": key, "title": song["title"], "artist": song["artist"], "dur": song["dur"], "lrc": info["lrc"], "env": info.get("env"),
                                                         "learn": False, "cover": bool(self.covers.get(key))})
                    if changed:
                        since, tries = tick, 0
                # the picture often arrives a moment after the title does
                if song and not self.covers.get(key) and tries < 6 and tick - since > 1 + tries:
                    tries += 1
                    if self.cover(player, song, key):
                        self.say(cover=key)
                state = song
                if song:
                    self.say(pos=round(song["pos"], 3), playing=song["playing"])
                if tick - moved > 3:
                    moved = tick
                    if ear.moved():
                        ear.close()
                        self.ear = ear = self.make_ear()
            for at, block in ear.read():
                heard = at
                last = np.concatenate([last, block])[-1024:]
            self.say(b=bands(last) if tick - heard < 0.25 else [0] * 48)
            time.sleep(max(0.004, 0.033 - (time.monotonic() - tick)))

    covers = {}

    def cover(self, player, song, key):
        if song["art"]:
            try:
                self.covers[key] = player.picture(song["art"])
            except Exception:
                traceback.print_exc()
        return bool(self.covers.get(key))
