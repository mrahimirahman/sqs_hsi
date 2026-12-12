"""SQS showcase video for HSI (English, narrated).

    python build_video.py            # narration (cached) + video -> out/sqs-hsi-showcase.mp4
    python build_video.py --still 7  # one preview frame of scene 7 -> out/still-07.png

Inputs: photos/ (Hospital Sultan Ismail photos from docs/images) and shots/ (English screenshots
from the e2e run of 12 Dec 2026, plus the Grafana Devices row). Narration: Microsoft neural voice
through edge-tts (needs internet). Video: the ffmpeg binary bundled with imageio-ffmpeg.
"""
import hashlib
import re
import subprocess
import sys
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).parent
SHOTS, PHOTOS, OUT, TTS = ROOT / "shots", ROOT / "photos", ROOT / "out", ROOT / "out" / "tts"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "en-GB-SoniaNeural"
W, H, FPS = 1920, 1080, 30
LEAD, TAIL, XFADE = 0.35, 0.75, 0.45  # seconds of silence before/after each scene's narration, crossfade

NAVY, NAVY2, TEAL, AMBER = (11, 31, 51), (18, 48, 75), (15, 118, 110), (245, 184, 61)
LIGHT, MUTED = (244, 246, 243), (201, 214, 226)

FONTS = Path("C:/Windows/Fonts")


def font(weight, size):
    name = {"bold": "segoeuib.ttf", "semi": "seguisb.ttf", "regular": "segoeui.ttf", "light": "segoeuil.ttf"}[weight]
    path = FONTS / name
    if not path.exists():
        path = FONTS / "segoeui.ttf"
    return ImageFont.truetype(str(path), size)


# ---------------------------------------------------------------- storyboard

SCENES = [
    dict(kind="photo", photo="gate_front.jpg", eyebrow="Hospital Sultan Ismail · Johor Bahru",
         title="SQS: Smart Queue System", line="One queue number for the whole visit",
         say="Every day, patients come to Hospital Sultan Ismail for clinic appointments, medicines and lab tests. "
             "This is SQS, the Smart Queue System, built for HSI and connected directly to HIS."),
    dict(kind="photo", photo="clinic.jpg", eyebrow="Today", title="Waiting is a guessing game",
         line="A number, a screen, and no idea how long",
         say="Today, a patient takes a number and waits in the hall, watching a screen. "
             "There is no way to know how long the wait will be. Step away, and you may miss your call. "
             "And at the pharmacy or the lab, there is often another queue to join."),
    dict(kind="photo", photo="main_lobby.jpg", eyebrow="With SQS", title="One patient, one journey",
         line="From check-in to medicine, on one number",
         say="A typical queue system stops at printing a ticket. SQS follows the patient through the whole visit. "
             "Let's walk through one patient's day."),
    dict(kind="screens", eyebrow="Step 1 · Check in", title="Check in at the kiosk in seconds",
         body="MyKad, appointment QR code or registration number",
         groups=[["02-kiosk-welcome", "03-kiosk-nur-identify"]],
         say="At the kiosk, the patient inserts their MyKad, scans the QR code from their appointment message, "
             "or types their registration number. SQS reads today's appointments straight from HIS."),
    dict(kind="screens", eyebrow="Step 1 · Check in", title="Priority is automatic",
         body="Senior citizens, OKU, pensioners and blood donors get their own series",
         groups=[["07-kiosk-ahmad-result", "08-kiosk-ahmad-ticket"]],
         say="Priority is automatic. Senior citizens, people with disabilities, pensioners and blood donors "
             "are placed in their own series. One number covers the whole visit, "
             "and a QR code puts the queue on the patient's own phone."),
    dict(kind="screens", eyebrow="Step 1 · Or on the phone", title="No kiosk? Use your phone",
         body="Scan the poster, check in and pay the registration fee by iPayment",
         groups=[["83-phone-poster-lookup", "78-phone-ipayment-page", "85-phone-paid-tracker"]],
         say="No kiosk needed. The patient scans the poster at registration, checks in on their phone, "
             "and pays the registration fee online through iPayment. "
             "The queue number arrives as soon as the payment is confirmed."),
    dict(kind="screens", eyebrow="Step 2 · Wait", title="Wait anywhere, not just in the hall",
         body="Live position, estimated wait, and a notification when 5 remain",
         groups=[["10-tracker-nur-waiting", "11-push-subscribe"]],
         say="While waiting, the phone shows how many patients are ahead, and an estimated waiting time. "
             "The patient can wait at the cafe. SQS sends a notification when only five patients remain."),
    dict(kind="screens", eyebrow="Step 3 · Called", title="Called on the phone and at the door",
         body="The same number, at the same moment, with an announcement",
         groups=[["24-tracker-ahmad-called", "23-door-enter"]],
         say="When it's their turn, the phone and the door display outside the room show the same number "
             "at the same moment, with an audio announcement. Nobody misses their call."),
    dict(kind="screens", eyebrow="Step 4 · Clinic staff", title="Simple for staff, in the HIS look",
         body="Record arrival with one scan; call the next patient with one key",
         groups=[["17-clinic-arrival"], ["21-staff-call-next-priority"]],
         say="Staff work in screens that look just like HIS. At the clinic counter, arrival is recorded with one scan. "
             "In the room, the doctor calls the next patient with a single key, "
             "and priority patients are placed fairly in the queue."),
    dict(kind="screens", eyebrow="Step 5 · Pharmacy and lab", title="The same number moves on",
         body="No new ticket for the pharmacy or the lab",
         groups=[["43-pharmacy-call-counter"], ["39-tracker-khairul-pharmacy", "51-tracker-hafiz-lab", "55-lab-result-ready"]],
         say="After the doctor, the same number moves on to the pharmacy or the lab. There is no new ticket to take. "
             "The phone shows when the medicine is being prepared, and reminds a fasting patient before their blood test."),
    dict(kind="screens", eyebrow="Family visits", title="One parent, several children",
         body="Linked tickets and one phone view for the whole family",
         groups=[["89-family-first-child", "91-family-tracker-switcher"]],
         say="When a parent brings more than one child, the tickets are linked, "
             "so the parent can follow every child from one phone."),
    dict(kind="screens", eyebrow="Step 6 · Feedback", title="Every visit is measured",
         body="Patients rate the visit; management sees results by clinic",
         groups=[["33-tracker-ahmad-done"], ["64-satisfaction-report"]],
         say="At the end of the visit, the patient rates their experience. "
             "Management sees satisfaction and waiting times for every clinic, every day."),
    dict(kind="screens", eyebrow="For HSI IT", title="IT sees a fault before patients do",
         body="Every kiosk and door display sends a heartbeat every minute",
         groups=[["95-grafana-devices"]],
         say="Behind the scenes, every kiosk and door display reports in every minute. "
             "If one stops, IT sees it in red within ninety seconds, with its location."),
    dict(kind="compare", eyebrow="The difference", title="Typical queue system vs SQS",
         rows=[("Ticket from a printer", "Check in at a kiosk or on your own phone"),
               ("Wait in the hall, watching a screen", "Live tracker and a notification on the phone"),
               ("A new queue at each counter", "One number for clinic, pharmacy and lab"),
               ("Priority sorted by hand", "Automatic priority: seniors, OKU, pensioners, donors"),
               ("Pay at the counter", "Registration fee paid online by iPayment"),
               ("Separate from HIS", "Connected to HIS appointments and visits"),
               ("Faults found by complaints", "Device heartbeat and live dashboards")],
         say="Put side by side, the difference is clear. A typical queue system gives a ticket and a screen. "
             "SQS gives patients control of their time, gives staff one simple flow, "
             "and gives management and IT the data to keep improving."),
    dict(kind="closing", photo="picture.webp", eyebrow="Next step",
         title="Pilot: specialist clinics and outpatient pharmacy",
         line="24 weeks  ·  built in-house by the HIS team  ·  English and Bahasa Melayu",
         say="SQS is built in-house by the HIS team, and HSI controls its own queue rules. "
             "The pilot covers the specialist clinics and the outpatient pharmacy, over twenty-four weeks. Thank you."),
]


# ---------------------------------------------------------------- narration

def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def srt_time(t):
    h, m, s = t.replace(",", ".").split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def narrate(i, text):
    """mp3 + sentence timings per scene, cached by text hash."""
    TTS.mkdir(parents=True, exist_ok=True)
    key = hashlib.sha1((VOICE + text).encode()).hexdigest()[:10]
    mp3, srt, wav = TTS / f"{i:02d}-{key}.mp3", TTS / f"{i:02d}-{key}.srt", TTS / f"{i:02d}-{key}.wav"
    if not wav.exists():
        run([sys.executable, "-m", "edge_tts", "--voice", VOICE, "--rate=-4%", "--text", text,
             "--write-media", str(mp3), "--write-subtitles", str(srt)])
        run([FFMPEG, "-y", "-i", str(mp3), "-ar", "48000", "-ac", "1", str(wav)])
    with wave.open(str(wav)) as wf:
        audio = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    cues = []
    for block in srt.read_text(encoding="utf-8").strip().split("\n\n"):
        lines = block.strip().splitlines()
        if len(lines) >= 3:
            a, b = lines[1].split(" --> ")
            cues.append((srt_time(a), srt_time(b), " ".join(lines[2:])))
    return audio, cues


# ---------------------------------------------------------------- drawing helpers

def wrap(draw, text, fnt, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if draw.textlength(test, font=fnt) <= width:
            cur = test
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def rounded(img, radius):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.size[0] - 1, img.size[1] - 1), radius, fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def with_shadow(sprite, blur=28, offset=(0, 18), opacity=110):
    pad = blur * 2
    canvas = Image.new("RGBA", (sprite.width + pad * 2, sprite.height + pad * 2), (0, 0, 0, 0))
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    alpha = sprite.getchannel("A").point(lambda v: v * opacity // 255)
    shadow.paste((0, 0, 0, 255), (pad + offset[0], pad + offset[1]), alpha)
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(sprite, (pad, pad))
    return canvas, pad


def device_sprite(name, height):
    """Screenshot in a frame that suits its shape: phone, kiosk tablet, or wide screen."""
    img = Image.open(SHOTS / f"{name}.png").convert("RGB")
    ratio = img.width / img.height
    if ratio < 0.6:  # phone
        bezel, r_out, r_in = 12, 54, 42
    elif ratio < 1.0:  # kiosk
        bezel, r_out, r_in = 18, 30, 14
    else:  # desktop / TV / dashboard
        bezel, r_out, r_in = 0, 18, 18
    inner_h = height - 2 * bezel
    inner = img.resize((round(inner_h * ratio), inner_h), Image.LANCZOS)
    inner = rounded(inner, r_in)
    frame = Image.new("RGBA", (inner.width + 2 * bezel, height), (0, 0, 0, 0))
    ImageDraw.Draw(frame).rounded_rectangle((0, 0, frame.width - 1, frame.height - 1), r_out,
                                            fill=(14, 22, 31, 255) if bezel else (0, 0, 0, 0))
    frame.alpha_composite(inner, (bezel, bezel))
    return frame


def layout_group(names, box_w, box_h, gap=44):
    """Same height for every screen in a group, scaled down until the row fits the box."""
    ratios = []
    for n in names:
        with Image.open(SHOTS / f"{n}.png") as im:
            ratios.append(im.width / im.height)
    h = box_h
    total = sum(h * r for r in ratios) + gap * (len(names) - 1)
    if total > box_w:
        h = (box_w - gap * (len(names) - 1)) / sum(ratios)
    sprites = [device_sprite(n, int(h)) for n in names]
    row_w = sum(s.width for s in sprites) + gap * (len(sprites) - 1)
    x, placed = (box_w - row_w) // 2, []
    for s in sprites:
        shadowed, pad = with_shadow(s)
        placed.append((shadowed, x - pad, (box_h - s.height) // 2 - pad))
        x += s.width + gap
    return placed


def gradient_bg():
    y = np.linspace(0, 1, H)[:, None]
    x = np.linspace(0, 1, W)[None, :]
    t = np.clip(0.55 * x + 0.45 * y, 0, 1)[..., None]
    a, b = np.array(NAVY2, float), np.array(NAVY, float)
    arr = (a * (1 - t) + b * t).astype(np.uint8)
    img = Image.fromarray(arr, "RGB").convert("RGBA")
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((W * 0.45, -H * 0.3, W * 1.25, H * 0.9), fill=(15, 118, 110, 60))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(160)))
    return img


def brand(draw):
    draw.rounded_rectangle((96, 58, 112, 74), 4, fill=TEAL)
    draw.text((124, 50), "SQS  ·  Hospital Sultan Ismail", font=font("semi", 26), fill=MUTED)


def text_block(draw, x, y, width, eyebrow, title, body, title_size=64):
    draw.text((x, y), eyebrow.upper(), font=font("bold", 28), fill=AMBER)
    y += 58
    tf = font("bold", title_size)
    for line in wrap(draw, title, tf, width):
        draw.text((x, y), line, font=tf, fill=LIGHT)
        y += int(title_size * 1.18)
    y += 22
    if body:
        bf = font("regular", 34)
        for line in wrap(draw, body, bf, width):
            draw.text((x, y), line, font=bf, fill=MUTED)
            y += 48
    return y


# ---------------------------------------------------------------- scenes

class Scene:
    def __init__(self, spec, dur):
        self.spec, self.dur = spec, dur
        self.kind = spec["kind"]
        getattr(self, "prep_" + self.kind)()

    # full-bleed photo, slow pan, text bottom-left
    def prep_photo(self):
        photo = Image.open(PHOTOS / self.spec["photo"]).convert("RGB")
        scale = max(W * 1.12 / photo.width, H * 1.12 / photo.height)
        big = photo.resize((round(photo.width * scale), round(photo.height * scale)), Image.LANCZOS)
        self.big = big.filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2)).convert("RGBA")
        overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        arr = np.zeros((H, W, 4), np.uint8)
        arr[..., :3] = NAVY
        yy = np.linspace(0, 1, H)[:, None]
        xx = np.linspace(0, 1, W)[None, :]
        arr[..., 3] = (np.clip(0.95 - 1.1 * xx + 0.55 * yy, 0.15, 0.92) * 255).astype(np.uint8)
        overlay = Image.fromarray(arr, "RGBA")
        d = ImageDraw.Draw(overlay)
        brand(d)
        text_block(d, 110, 560, 1100, self.spec["eyebrow"], self.spec["title"], self.spec["line"], title_size=84)
        self.overlay = overlay

    def frame_photo(self, t):
        p = t / max(self.dur, 0.01)
        dx = int((self.big.width - W) * (0.15 + 0.7 * p))
        dy = int((self.big.height - H) * (0.6 - 0.2 * p))
        frame = self.big.crop((dx, dy, dx + W, dy + H))
        frame.alpha_composite(self.overlay)
        return frame

    # navy background, text left, screens right; groups replace each other
    def prep_screens(self):
        self.bg = gradient_bg()
        d = ImageDraw.Draw(self.bg)
        brand(d)
        text_block(d, 110, 300, 560, self.spec["eyebrow"], self.spec["title"], self.spec["body"])
        self.box = (720, 120, 1830 - 720, 800)
        self.groups = [layout_group(g, self.box[2], self.box[3]) for g in self.spec["groups"]]

    def frame_screens(self, t):
        frame = self.bg.copy()
        n = len(self.groups)
        span = self.dur / n
        gi = min(int(t / span), n - 1)
        local = t - gi * span
        bx, by = self.box[0], self.box[1]
        for k, (sprite, x, y) in enumerate(self.groups[gi]):
            appear = np.clip((local - 0.15 - 0.18 * k) / 0.55, 0, 1)
            ease = 1 - (1 - appear) ** 3
            if gi < n - 1 and local > span - 0.35:  # fade out before the next group
                ease *= max(0.0, (span - local) / 0.35)
            if ease <= 0:
                continue
            drift = int(10 * (1 - local / span))
            yy = by + y + int(46 * (1 - ease)) + drift
            s = sprite
            if ease < 1:
                s = sprite.copy()
                s.putalpha(sprite.getchannel("A").point(lambda v, e=ease: int(v * e)))
            frame.alpha_composite(s, (bx + x, yy))
        return frame

    # comparison table, rows appear one by one
    def prep_compare(self):
        self.bg = gradient_bg()
        d = ImageDraw.Draw(self.bg)
        brand(d)
        d.text((110, 120), self.spec["eyebrow"].upper(), font=font("bold", 28), fill=AMBER)
        d.text((110, 166), self.spec["title"], font=font("bold", 64), fill=LIGHT)
        self.x0, self.x1, self.x2 = 110, 760, 1810
        self.y0, self.rh = 350, 80
        hf = font("bold", 30)
        d.text((self.x0 + 24, self.y0 - 52), "Typical queue system", font=hf, fill=(150, 165, 180))
        d.text((self.x1 + 24, self.y0 - 52), "SQS", font=hf, fill=AMBER)
        self.rows = []
        for i, (old, new) in enumerate(self.spec["rows"]):
            row = Image.new("RGBA", (self.x2 - self.x0, self.rh - 10), (0, 0, 0, 0))
            rd = ImageDraw.Draw(row)
            rd.rounded_rectangle((0, 0, self.x1 - self.x0 - 16, row.height - 1), 14, fill=(255, 255, 255, 18))
            rd.rounded_rectangle((self.x1 - self.x0, 0, row.width - 1, row.height - 1), 14, fill=(15, 118, 110, 235))
            cy = row.height // 2
            # cross
            cx = 34
            rd.line((cx - 11, cy - 11, cx + 11, cy + 11), fill=(150, 165, 180), width=4)
            rd.line((cx - 11, cy + 11, cx + 11, cy - 11), fill=(150, 165, 180), width=4)
            rd.text((66, cy), old, font=font("regular", 31), fill=(190, 202, 214), anchor="lm")
            # tick
            tx = self.x1 - self.x0 + 36
            rd.line((tx - 13, cy, tx - 3, cy + 11, tx + 15, cy - 12), fill=AMBER, width=6, joint="curve")
            rd.text((tx + 34, cy), new, font=font("semi", 31), fill=LIGHT, anchor="lm")
            self.rows.append(row)

    def frame_compare(self, t):
        frame = self.bg.copy()
        n = len(self.rows)
        reveal_until = max(self.dur * 0.55, 2.5)
        for i, row in enumerate(self.rows):
            a = np.clip((t - 0.3 - i * reveal_until / n) / 0.45, 0, 1)
            if a <= 0:
                continue
            ease = 1 - (1 - a) ** 3
            r = row
            if ease < 1:
                r = row.copy()
                r.putalpha(row.getchannel("A").point(lambda v, e=ease: int(v * e)))
            frame.alpha_composite(r, (self.x0 + int(40 * (1 - ease)), self.y0 + i * self.rh))
        return frame

    # blurred photo fill + sharp portrait card + closing text
    def prep_closing(self):
        photo = Image.open(PHOTOS / self.spec["photo"]).convert("RGB")
        scale = max(W / photo.width, H / photo.height)
        fill = photo.resize((round(photo.width * scale), round(photo.height * scale)), Image.LANCZOS)
        fill = fill.crop(((fill.width - W) // 2, (fill.height - H) // 2, (fill.width - W) // 2 + W, (fill.height - H) // 2 + H))
        fill = fill.filter(ImageFilter.GaussianBlur(26)).convert("RGBA")
        fill.alpha_composite(Image.new("RGBA", (W, H), NAVY + (205,)))
        card_h = 820
        card = photo.resize((round(photo.width * card_h / photo.height), card_h), Image.LANCZOS)
        card = rounded(card.filter(ImageFilter.UnsharpMask(radius=2, percent=50)), 26)
        self.card, self.card_pad = with_shadow(card)
        d = ImageDraw.Draw(fill)
        brand(d)
        y = text_block(d, 110, 300, 1060, self.spec["eyebrow"], self.spec["title"], self.spec["line"], title_size=70)
        d.text((110, y + 50), "SQS", font=font("bold", 120), fill=LIGHT)
        d.text((110, y + 200), "Smart Queue System  ·  Hospital Sultan Ismail", font=font("semi", 34), fill=AMBER)
        self.bg = fill

    def frame_closing(self, t):
        frame = self.bg.copy()
        a = np.clip((t - 0.2) / 0.8, 0, 1)
        ease = 1 - (1 - a) ** 3
        c = self.card
        if ease < 1:
            c = self.card.copy()
            c.putalpha(self.card.getchannel("A").point(lambda v, e=ease: int(v * e)))
        frame.alpha_composite(c, (1340 - self.card_pad + int(40 * (1 - ease)), 130 - self.card_pad))
        return frame

    def frame(self, t):
        return getattr(self, "frame_" + self.kind)(t)


# ---------------------------------------------------------------- subtitles and progress

SUB_FONT = None


def subtitle_layer(text):
    global SUB_FONT
    SUB_FONT = SUB_FONT or font("semi", 36)
    tmp = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    lines = wrap(tmp, text, SUB_FONT, 1500)
    lh = 50
    h = lh * len(lines) + 28
    wmax = max(tmp.textlength(l, font=SUB_FONT) for l in lines)
    layer = Image.new("RGBA", (int(wmax) + 56, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle((0, 0, layer.width - 1, h - 1), 14, fill=(6, 14, 24, 190))
    for i, l in enumerate(lines):
        d.text((layer.width // 2, 14 + i * lh + lh // 2), l, font=SUB_FONT, fill=(255, 255, 255), anchor="mm")
    return layer


def main():
    OUT.mkdir(exist_ok=True)
    still = None
    if "--still" in sys.argv:
        still = int(sys.argv[sys.argv.index("--still") + 1])

    print("narration ...")
    narr = [narrate(i, s["say"]) for i, s in enumerate(SCENES)]
    durs = [LEAD + len(a) / 48000 + TAIL for a, _ in narr]
    total = sum(durs)
    print(f"{len(SCENES)} scenes, {total:.1f} s")

    # one audio track: narration placed after each scene's lead-in
    track = np.zeros(int(total * 48000) + 48000, np.int16)
    pos = 0.0
    for (audio, _), d in zip(narr, durs):
        start = int((pos + LEAD) * 48000)
        track[start:start + len(audio)] = audio
        pos += d
    wav_path = OUT / "narration.wav"
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(48000)
        wf.writeframes(track[: int(total * 48000)].tobytes())

    if still is not None:
        sc = Scene(SCENES[still], durs[still])
        fr = sc.frame(durs[still] * 0.6).convert("RGB")
        cue = narr[still][1][0][2] if narr[still][1] else ""
        if cue:
            sub = subtitle_layer(cue)
            fr = fr.convert("RGBA")
            fr.alpha_composite(sub, ((W - sub.width) // 2, H - sub.height - 40))
        fr.convert("RGB").save(OUT / f"still-{still:02d}.png")
        print("still written")
        return

    out_mp4 = OUT / "sqs-hsi-showcase.mp4"
    proc = subprocess.Popen([FFMPEG, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                             "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", str(wav_path),
                             "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
                             "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", str(out_mp4)],
                            stdin=subprocess.PIPE)
    prev_last = None
    elapsed = 0.0
    sub_cache = {}
    for i, (spec, d) in enumerate(zip(SCENES, durs)):
        print(f"scene {i + 1}/{len(SCENES)} ({spec['kind']}, {d:.1f} s)")
        sc = Scene(spec, d)
        cues = narr[i][1]
        frames = int(round(d * FPS))
        last = None
        for f in range(frames):
            t = f / FPS
            fr = sc.frame(t)
            # subtitle for the sentence being spoken
            st = t - LEAD
            cue = next((c for c in cues if c[0] - 0.05 <= st <= c[1] + 0.25), None)
            if cue:
                sub = sub_cache.get(cue[2]) or sub_cache.setdefault(cue[2], subtitle_layer(cue[2]))
                fr.alpha_composite(sub, ((W - sub.width) // 2, H - sub.height - 44))
            # overall progress line
            prog = (elapsed + t) / total
            ImageDraw.Draw(fr).rectangle((0, H - 6, int(W * prog), H), fill=TEAL + (255,))
            rgb = fr.convert("RGB")
            if prev_last is not None and t < XFADE:
                rgb = Image.blend(prev_last, rgb, t / XFADE)
            proc.stdin.write(rgb.tobytes())
            last = rgb
        prev_last = last
        elapsed += d
    proc.stdin.close()
    proc.wait()
    print("written", out_mp4)


if __name__ == "__main__":
    main()
