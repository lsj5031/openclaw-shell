#!/usr/bin/env python3
"""Compose the OpenClaw Shell promo from the recorded take.

Input: the raw 1920 x 1080 gdigrab recording and `events.json` from
run_flow_timed.py (`beats` maps each beat printed by test/.visual/promo.test.tsx
to milliseconds since ffmpeg started).

Output: docs/media/openclaw-shell-promo.mp4 (H.264, silent), .webm (VP9, when
ffmpeg has libvpx-vp9) and -poster.png. The timeline is a title card, seven
scenes cut from the take around the beat markers (each shown in a rounded window
on the app's own Space Dark palette with an eyebrow and a caption), and an end
card. Crossfades join the segments; no frame is invented inside the app window.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1920, 1080, 30
WX, WY, WW, WH, WR = 128, 128, 1664, 936, 16

INK = (242, 244, 250)
MUTED = (169, 176, 196)
FAINT = (127, 134, 155)
DEEP = (12, 14, 21)
TILE = (34, 38, 52)
ORANGE = (255, 106, 61)
GOLD = (255, 193, 94)

INTRO_SECONDS = 2.4
OUTRO_SECONDS = 2.8
CROSS_SECONDS = 0.35

FONT_CANDIDATES = {
    "bold": ["segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"],
    "semibold": ["seguisb.ttf", "segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"],
    "regular": ["segoeui.ttf", "arial.ttf", "DejaVuSans.ttf"],
}

# name, start beat + offset, end beat + offset, eyebrow, caption.
# Raw ranges never overlap: each end is 0.10 s before the next start.
SCENES = [
    ("tour", ("tour", -0.55), ("build", -0.55), "CHAT", "One native window for your gateway"),
    ("build", ("build", -0.45), ("image", -0.45), "REPLIES", "Code blocks and file cards, built in"),
    ("image", ("image", -0.15), ("typing", -0.60), "IMAGES", "Pictures inline. Select to enlarge."),
    ("running", ("typing", -0.50), ("approval", -0.45), "REPLIES", "Type. Send. Watch it stream. Stop anytime."),
    ("approval", ("approval", -0.30), ("settings", -0.45), "APPROVALS", "You decide what runs on your PC"),
    ("settings", ("settings", -0.35), ("search", -0.45), "SETTINGS", "Remote commands are off by default"),
    ("search", ("search", -0.35), ("done", 0.10), "SESSIONS", "Find any chat by title or message"),
]
MAX_SCENE = {"tour": 3.8, "build": 3.8, "image": 4.6, "running": 5.4, "approval": 4.8, "settings": 4.4, "search": 3.6}


def font(style: str, size: int) -> ImageFont.FreeTypeFont:
    for base in (Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/dejavu"), Path("/Library/Fonts")):
        for name in FONT_CANDIDATES[style]:
            path = base / name
            if path.exists():
                return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def gradient_bg(glow_x: float = 0.78, glow_y: float = -0.10, glow_strength: float = 0.30) -> Image.Image:
    """Space Dark vertical gradient with a warm claw glow."""
    yy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    top = np.array(TILE, dtype=np.float32)
    bottom = np.array(DEEP, dtype=np.float32)
    base = top[None, None, :] * (1.0 - yy[:, :, None]) + bottom[None, None, :] * yy[:, :, None]
    xx = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]
    gy = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    orange = np.array(ORANGE, dtype=np.float32)
    gold = np.array(GOLD, dtype=np.float32)
    g1 = np.exp(-(((xx - glow_x) / 0.34) ** 2 + ((gy - glow_y) / 0.46) ** 2))
    g2 = np.exp(-(((xx - 0.06) / 0.30) ** 2 + ((gy - 0.04) / 0.38) ** 2))
    out = base + g1[:, :, None] * orange[None, None, :] * glow_strength + g2[:, :, None] * gold[None, None, :] * (glow_strength * 0.35)
    out = np.clip(out, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGB")


def draw_spaced(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str, fnt: ImageFont.FreeTypeFont, fill: tuple[int, int, int], spacing: float = 2.6) -> None:
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += draw.textlength(ch, font=fnt) + spacing


def caption_bg(eyebrow: str, caption: str) -> Image.Image:
    img = gradient_bg(0.86, -0.16, 0.26)
    draw = ImageDraw.Draw(img)
    draw_spaced(draw, (WX, 30), eyebrow.upper(), font("bold", 19), ORANGE, 3.0)
    draw.text((WX, 58), caption, font=font("bold", 40), fill=INK)
    # Soft shadow under the window frame.
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow)
    shadow_draw.rounded_rectangle([WX - 6, WY - 2, WX + WW + 6, WY + WH + 14], radius=WR + 8, fill=(0, 0, 0, 165))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    img = Image.alpha_composite(img.convert("RGBA"), shadow).convert("RGB")
    return img


def rounded_mask() -> Image.Image:
    mask = Image.new("L", (WW, WH), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, WW - 1, WH - 1], radius=WR, fill=255)
    return mask


def paste_app(bg: Image.Image, app_frame: Image.Image, mask: Image.Image) -> Image.Image:
    frame = bg.copy()
    resized = app_frame.resize((WW, WH), Image.LANCZOS)
    ImageDraw.Draw(resized).rounded_rectangle([0, 0, WW - 1, WH - 1], radius=WR, outline=(86, 92, 112), width=2)
    frame.paste(resized, (WX, WY), mask)
    return frame


def intro_card(assets: Path) -> Image.Image:
    img = gradient_bg(0.5, 0.42, 0.34)
    icon = Image.open(assets / "icon.png").convert("RGBA")
    icon.thumbnail((210, 210), Image.LANCZOS)
    ix, iy = (W - icon.width) // 2, 196
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([W / 2 - 230, iy - 50, W / 2 + 230, iy + 280], fill=(255, 106, 61, 120))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    img.paste(icon, (ix, iy), icon)
    lockup = Image.open(assets / "brand" / "lockup-horizontal-dark.png").convert("RGBA")
    lockup.thumbnail((620, 140), Image.LANCZOS)
    img.paste(lockup, ((W - lockup.width) // 2, 458), lockup)
    draw = ImageDraw.Draw(img)
    sub = "One native chat window for your OpenClaw gateway"
    sub_font = font("semibold", 34)
    sw = draw.textlength(sub, font=sub_font)
    draw.text(((W - sw) / 2, 646), sub, font=sub_font, fill=INK)
    small = "PORTABLE FOR WINDOWS   ·   FREE AND OPEN SOURCE"
    small_font = font("bold", 19)
    tw = sum(draw.textlength(c, font=small_font) + 2.8 for c in small) - 2.8
    draw_spaced(draw, (int((W - tw) / 2), 724), small, small_font, GOLD, 2.8)
    return img


def outro_card(assets: Path) -> Image.Image:
    img = gradient_bg(0.5, 0.95, 0.36)
    icon = Image.open(assets / "icon.png").convert("RGBA")
    icon.thumbnail((140, 140), Image.LANCZOS)
    img.paste(icon, ((W - icon.width) // 2, 196), icon)
    draw = ImageDraw.Draw(img)
    line = "Your OpenClaw gateway, in one clean window."
    head_font = font("bold", 58)
    lw = draw.textlength(line, font=head_font)
    draw.text(((W - lw) / 2, 392), line, font=head_font, fill=INK)
    url = "github.com/lsj5031/openclaw-shell"
    url_font = font("semibold", 36)
    uw = draw.textlength(url, font=url_font)
    draw.text(((W - uw) / 2, 512), url, font=url_font, fill=GOLD)
    # Download pill.
    pill_text = "Free download for Windows"
    pill_font = font("bold", 32)
    probe = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    box = probe.textbbox((0, 0), pill_text, font=pill_font)
    tw, th = box[2] - box[0], box[3] - box[1]
    pw, ph = tw + 84, th + 44
    pill = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(pill)
    # Horizontal claw gradient via a vertical ramp mask.
    grad = Image.new("RGB", (pw, ph))
    ramp = np.linspace(0.0, 1.0, pw, dtype=np.float32)
    gcol = (np.array(GOLD)[None, :] * (1 - ramp[:, None]) + np.array(ORANGE)[None, :] * ramp[:, None]).astype(np.uint8)
    grad = Image.fromarray(np.repeat(gcol[None, :, :], ph, axis=0), "RGB").convert("RGBA")
    pmask = Image.new("L", (pw, ph), 0)
    ImageDraw.Draw(pmask).rounded_rectangle([0, 0, pw - 1, ph - 1], radius=ph // 2, fill=255)
    grad.putalpha(pmask)
    pill = grad
    pdraw = ImageDraw.Draw(pill)
    pdraw.text(((pw - tw) / 2 - box[0], (ph - th) / 2 - box[1]), pill_text, font=pill_font, fill=(26, 13, 6))
    img.paste(pill, ((W - pw) // 2, 616), pill)
    small = "Windows 10 or 11   ·   Portable zip   ·   No installer   ·   MIT"
    small_font = font("regular", 26)
    sw = draw.textlength(small, font=small_font)
    draw.text(((W - sw) / 2, 742), small, font=small_font, fill=MUTED)
    return img


def resolve(beats: dict[str, int], spec: tuple[str, float]) -> float:
    name, offset = spec
    if name not in beats:
        raise SystemExit(f"missing beat {name!r} in events.json")
    return beats[name] / 1000.0 + offset


class RawFrames:
    """Reads rgb24 frames sequentially from the raw take."""

    def __init__(self, raw: Path):
        self.process = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-i", str(raw), "-vf", f"fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
            stdout=subprocess.PIPE,
        )
        assert self.process.stdout is not None
        self.stream = self.process.stdout
        self.index = 0
        self.frame_size = W * H * 3

    def read(self) -> Image.Image | None:
        data = self.stream.read(self.frame_size)
        if len(data) < self.frame_size:
            return None
        self.index += 1
        return Image.frombytes("RGB", (W, H), data)

    def seek(self, target: int) -> None:
        while self.index < target:
            data = self.stream.read(self.frame_size)
            if len(data) < self.frame_size:
                raise SystemExit(f"the raw take ended at frame {self.index}, before frame {target}")
            self.index += 1

    def close(self) -> None:
        self.process.stdout.close()  # type: ignore[union-attr]
        self.process.terminate()
        self.process.wait()


def encode_mp4(frames_iter, out_path: Path) -> None:
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
        "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", "-an", str(out_path),
    ]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert enc.stdin is not None
    try:
        for frame in frames_iter:
            enc.stdin.write(frame)
    finally:
        enc.stdin.close()
    if enc.wait() != 0:
        raise SystemExit("ffmpeg mp4 encode failed")


def has_encoder(name: str) -> bool:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True)
    return name in out.stdout


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True)
    parser.add_argument("--events", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--assets", default="assets")
    parser.add_argument("--skip-webm", action="store_true")
    args = parser.parse_args()

    raw = Path(args.raw)
    events = json.loads(Path(args.events).read_text(encoding="utf-8"))
    beats = events["beats"]
    assets = Path(args.assets)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    mask = rounded_mask()
    scenes = []
    for name, start_spec, end_spec, eyebrow, caption in SCENES:
        start = resolve(beats, start_spec)
        end = resolve(beats, end_spec)
        duration = end - start
        if duration <= 0.5:
            raise SystemExit(f"scene {name} is too short: {duration:.2f}s")
        if duration > MAX_SCENE[name]:
            end = start + MAX_SCENE[name]
            duration = MAX_SCENE[name]
        start_f = int(round(start * FPS))
        end_f = int(round(end * FPS))
        scenes.append({
            "name": name, "eyebrow": eyebrow, "caption": caption,
            "start_f": start_f, "end_f": end_f, "frames": end_f - start_f,
            "raw_bg": caption_bg(eyebrow, caption),
        })

    intro = intro_card(assets)
    outro = outro_card(assets)
    overlap = int(round(CROSS_SECONDS * FPS))
    segments = [
        {"kind": "static", "image": intro, "frames": int(round(INTRO_SECONDS * FPS))},
        *[{"kind": "scene", **s} for s in scenes],
        {"kind": "static", "image": outro, "frames": int(round(OUTRO_SECONDS * FPS))},
    ]

    # Where the running scene sits on the output timeline, for the poster.
    cursor = 0
    poster_target = None
    for i, seg in enumerate(segments):
        seg_out_start = cursor
        emit_here = seg["frames"] - (overlap if i < len(segments) - 1 else 0)
        if seg.get("name") == "running":
            poster_target = seg_out_start + int(emit_here * 0.58)
        cursor += emit_here
    total_out = cursor
    print(f"[compose] {len(scenes)} scenes, {total_out} frames, {total_out / FPS:.1f}s")
    for seg in segments:
        print(f"[compose]   {seg.get('name', seg['kind']):8s} {seg['frames'] / FPS:.2f}s")

    raw_frames = RawFrames(raw)

    def scene_frames(scene: dict):
        raw_frames.seek(scene["start_f"])
        for _ in range(scene["frames"]):
            app_frame = raw_frames.read()
            if app_frame is None:
                raise SystemExit(f"the raw take ended inside scene {scene['name']}")
            yield paste_app(scene["raw_bg"], app_frame, mask)

    def segment_frames(seg: dict):
        if seg["kind"] == "static":
            for _ in range(seg["frames"]):
                yield seg["image"]
        else:
            yield from scene_frames(seg)

    # Emit the timeline with crossfades, writing the poster frame along the way.
    poster_holder: dict[str, Image.Image] = {}

    def timeline():
        pending: list[Image.Image] = []
        out_index = 0
        for seg_index, seg in enumerate(segments):
            iterator = segment_frames(seg)
            if seg_index == 0:
                for image in iterator:
                    pending.append(image)
                    if len(pending) > overlap:
                        frame = pending.pop(0)
                        if poster_target == out_index:
                            poster_holder["image"] = frame.copy()
                        out_index += 1
                        yield frame.tobytes()
                continue
            k = len(pending)
            incoming: list[Image.Image] = []
            for _ in range(k):
                try:
                    incoming.append(next(iterator))
                except StopIteration:
                    break
            for i in range(len(incoming)):
                alpha = (i + 1) / (len(incoming) + 1)
                blended = Image.blend(pending[i], incoming[i], alpha)
                if poster_target == out_index:
                    poster_holder["image"] = blended.copy()
                out_index += 1
                yield blended.tobytes()
            pending = []
            for image in iterator:
                pending.append(image)
                if len(pending) > overlap:
                    frame = pending.pop(0)
                    if poster_target == out_index:
                        poster_holder["image"] = frame.copy()
                    out_index += 1
                    yield frame.tobytes()
        for frame in pending:
            if poster_target == out_index:
                poster_holder["image"] = frame.copy()
            out_index += 1
            yield frame.tobytes()
        assert out_index == total_out, f"emitted {out_index} frames, expected {total_out}"

    mp4 = out_dir / "openclaw-shell-promo.mp4"
    encode_mp4(timeline(), mp4)
    raw_frames.close()
    print(f"[compose] wrote {mp4} ({mp4.stat().st_size / 1024 / 1024:.1f} MB)")

    poster = out_dir / "openclaw-shell-promo-poster.png"
    if "image" not in poster_holder:
        raise SystemExit("no poster frame was captured")
    poster_holder["image"].save(poster, optimize=True)
    print(f"[compose] wrote {poster} ({poster.stat().st_size / 1024:.0f} KB)")

    if not args.skip_webm and has_encoder("libvpx-vp9"):
        webm = out_dir / "openclaw-shell-promo.webm"
        cmd = [
            "ffmpeg", "-y", "-v", "error", "-i", str(mp4),
            "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-row-mt", "1",
            "-cpu-used", "2", "-g", "60", "-pix_fmt", "yuv420p", "-an", str(webm),
        ]
        if subprocess.run(cmd).returncode == 0:
            print(f"[compose] wrote {webm} ({webm.stat().st_size / 1024 / 1024:.1f} MB)")
        else:
            print("[compose] webm encode failed; the MP4 and poster are complete", file=sys.stderr)
    else:
        print("[compose] libvpx-vp9 not available; skipped the WebM")
    return 0


if __name__ == "__main__":
    sys.exit(main())
