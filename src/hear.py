"""Words for the YouTube video that is playing in the app: live captions, made on this PC.
It hears what the speakers play, a few seconds at a time. The sound stays in memory for under a minute and is
never saved or sent. Only the words and their times are kept."""
import threading
import time
import traceback

import numpy as np

RATE = 16000


class Hear:
    """words(sound, start) -> [[word, start, end], ...]; show(words, until, late, note) is called as they are heard."""

    def __init__(self, words, show, heard=(), done=(), dur=0, make_ear=None, writing=True):
        if make_ear is None:
            from live import Ear as make_ear
        self.words, self.show, self.make_ear, self.dur = words, show, make_ear, dur
        self.all, self.ranges = [list(w) for w in heard if w], [list(r) for r in done]
        self.at = None  # (place in the video, our clock, moving)
        self.stop, self.lock = threading.Event(), threading.Lock()
        self.buf, self.start, self.closed = np.zeros(0, np.float32), 0.0, []
        self.quiet, self.late, self.writing = 0.0, 3.0, writing
        self.last, self.last_at = np.zeros(1024, np.float32), 0.0
        self.threads = [threading.Thread(target=self.run, args=(f,), daemon=True) for f in ((self.catch, self.write) if writing else (self.catch,))]

    def go(self):
        for t in self.threads:
            t.start()

    def tell(self, pos, moving):
        """Where the video is right now, from the video's own page."""
        self.at = (float(pos), time.monotonic(), bool(moving))

    def bars(self):
        from live import bands
        return bands(self.last) if time.monotonic() - self.last_at < 0.25 else [0] * 48

    def share(self):
        return sum(b - a for a, b in self.ranges) / self.dur if self.dur else 0.0

    def gap(self):
        """The first place that has not been heard yet."""
        t = 0.0
        for a, b in self.ranges:
            if a > t + 2:
                break
            t = max(t, b)
        return round(max(0.0, t - 1), 1)

    def known(self, t):
        return any(a - 0.2 <= t <= b + 0.2 for a, b in self.ranges)

    def run(self, part):
        try:
            part()
        except Exception as e:
            traceback.print_exc()
            self.stop.set()
            self.show(self.all, None, 0, "The words could not be heard on this PC. You can still add them yourself." if part == self.write else f"The sound could not be heard: {str(e)[:120]}")

    def catch(self):
        """Collect the sound, filed by its place in the video."""
        if self.stop.is_set():
            return
        ear, checked = self.make_ear(), time.monotonic()  # the only place that opens the sound for a video
        print("listening to", getattr(ear, "name", "?"), getattr(ear, "rate", "?"))
        try:
            while not self.stop.is_set():
                for at, block in ear.read():
                    self.last, self.last_at = np.concatenate([self.last, block])[-1024:], at
                    if self.writing:
                        self.add(at, block)
                if time.monotonic() - checked > 3:
                    checked = time.monotonic()
                    if ear.moved():
                        ear.close()
                        ear = self.make_ear()
                time.sleep(0.03)
        finally:
            ear.close()

    def add(self, at, block):
        if not self.at:
            return
        pos, clock, moving = self.at
        begin = pos + (at - clock) - len(block) / RATE
        with self.lock:
            end = self.start + len(self.buf) / RATE
            if not moving or at - clock > 2.5:
                return  # paused, or an advert: carry on from the same place later
            if self.known(begin) and not len(self.buf):
                return
            if len(self.buf) and abs(begin - end) > 0.35:  # moved to another place
                self.cut()
            if not len(self.buf):
                self.start = max(0.0, begin)
            self.buf = np.concatenate([self.buf, block.astype(np.float32)])
            level = float(np.sqrt(np.mean(block ** 2))) if len(block) else 0.0
            self.quiet = self.quiet + len(block) / RATE if level < 1e-4 else 0.0

    def cut(self):
        if len(self.buf) > 1.5 * RATE:
            self.closed = (self.closed + [(self.start, self.buf)])[-3:]
        self.buf = np.zeros(0, np.float32)

    def write(self):
        """Turn it into words, a little behind the music."""
        done, warned = None, False
        while not self.stop.is_set():
            with self.lock:
                if self.closed:
                    start, sound, last = *self.closed.pop(0), True
                else:
                    start, sound, last = self.start, self.buf, False
            if not len(sound):
                done = None
                time.sleep(0.15)
                continue
            if self.quiet > 8 and not warned:
                warned = True
                self.show(self.all, None, 0, "It is very quiet. Turn the sound up so the app can hear the words.")
            if done is None or not start <= done <= start + len(sound) / RATE:
                done = start
            end = start + len(sound) / RATE
            new = end - done
            pos, clock, moving = self.at or (0, 0, True)
            over = not last and not moving and self.dur and pos > self.dur - 4  # the video has finished
            if new < (0.6 if last or over else 3.2):
                if not last:
                    time.sleep(0.1)
                continue
            if new > 24:  # behind, for example while the speech model was loading
                end, last_piece = done + 24, False
            else:
                last_piece = last
            a = max(start, done - 5)  # some sound from before, so words make sense
            piece = sound[int((a - start) * RATE):int((end - start) * RATE)]
            peak = float(np.abs(piece).max()) if len(piece) else 0.0
            t0 = time.monotonic()
            found = self.words(piece / max(peak, 0.004) * 0.9, a) if peak > 1e-3 else []
            print(f"heard {a:.1f}-{end:.1f}s peak {peak:.3f} words {len(found)} in {time.monotonic() - t0:.1f}s")
            edge = end + 1 if over else end - 0.3 if last_piece else end - 0.6  # a word cut in half waits for the next piece
            fresh = [w for w in found if w[1] >= done - 0.15 and w[2] <= edge]
            to = end if over else end - 0.5 if last_piece else max(fresh[-1][2] + 0.02 if fresh else done, end - 1.6)
            self.keep(done, to, fresh)
            if last and not last_piece:  # the rest of a finished piece
                with self.lock:
                    self.closed.insert(0, (max(start, to - 5), sound[int((max(start, to - 5) - start) * RATE):]))
            elif not last:
                with self.lock:  # let go of sound that is not needed any more
                    drop = int((to - 6 - self.start) * RATE)
                    if self.start == start and drop > 0:
                        self.buf, self.start = self.buf[drop:], self.start + drop / RATE
            done = None if last_piece else to
            pos, clock, moving = self.at or (to, time.monotonic(), False)
            behind = pos + (time.monotonic() - clock if moving else 0) - to
            self.late += (min(max(behind + 3.4, 3.5), 30) - self.late) * 0.4
            self.show(self.all, to, self.late, None)

    def keep(self, a, b, fresh):
        self.all = sorted([w for w in self.all if not a - 0.05 <= w[1] < b] + fresh, key=lambda w: w[1])
        out = []
        for r in sorted(self.ranges + [[a, b]]):
            if out and r[0] <= out[-1][1] + 0.3:
                out[-1][1] = max(out[-1][1], r[1])
            else:
                out.append(list(r))
        self.ranges = [[round(x, 2), round(y, 2)] for x, y in out]
