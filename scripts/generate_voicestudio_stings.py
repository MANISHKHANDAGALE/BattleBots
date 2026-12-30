#!/usr/bin/env python3
"""Generate English & Hindi announcer stings for JUGAAD WARS using VoiceStudio.

Prerequisites:
  - Local VoiceStudio backend running at http://localhost:3900
  - ffmpeg available in PATH for -14 LUFS humanized mastering -> mono OGG

Usage:
  python3 scripts/generate_voicestudio_stings.py
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

BASE_URL = "http://localhost:3900"
OUT_ROOT = Path(__file__).resolve().parent.parent / "packages" / "client" / "public" / "assets" / "vo"

STINGS: dict[str, dict[str, str]] = {
    "en": {
        "countdown": "Three. Two. One. Let's roll!",
        "launch_perfect": "Overclock launch! Chala!",
        "burst_ko": "Burst K O! Shattered!",
        "ring_out": "Ring out! Straight into the dockyard pit!",
        "overdrive": "Yantra Overdrive activated!",
        "victory": "Victory! Champion of Mumbai Dockyard!",
        "defeat": "Knocked out! Rebuild and run it back!",
    },
    "hi": {
        "countdown": "Teen. Do. Ek. Chala!",
        "launch_perfect": "Ekdum kadak launch! Overclock!",
        "burst_ko": "Dhamaka Burst K O!",
        "ring_out": "Bahar phenk diya! Ring out!",
        "overdrive": "Yantra Overdrive chalu!",
        "victory": "Jeet gaye! Mumbai Dockyard ka champion!",
        "defeat": "Haar gaye! Garage jaao aur wapas aao!",
    },
}

MASTER_FILTER = (
    "highpass=f=90,treble=g=-2.8:f=6500,"
    "asoftclip=type=tanh:threshold=0.88:output=0.95,"
    "loudnorm=I=-14:TP=-1.2:LRA=3.0"
)


def backend_online() -> bool:
    for path in ("/health", "/api/health", "/"):
        try:
            with urllib.request.urlopen(f"{BASE_URL}{path}", timeout=2):
                return True
        except Exception:
            continue
    return False


def synthesize(text: str, lang: str, raw_wav: Path) -> bool:
    payload = json.dumps({
        "text": text,
        "language": lang,
        "voice": "energetic_commentator",
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE_URL}/api/tts",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw_wav.write_bytes(resp.read())
            return True
    except (urllib.error.URLError, OSError) as exc:
        print(f"FAIL [{lang}] {raw_wav.stem}: {exc}", file=sys.stderr)
        return False


def master_to_ogg(raw_wav: Path, out_ogg: Path) -> bool:
    if not shutil.which("ffmpeg"):
        print("WARN ffmpeg not found; skipping mastering", file=sys.stderr)
        return False
    cmd = [
        "ffmpeg", "-y", "-i", str(raw_wav),
        "-af", MASTER_FILTER,
        "-ar", "48000", "-ac", "1",
        "-c:a", "libvorbis", "-q:a", "4",
        str(out_ogg),
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return res.returncode == 0


def main() -> int:
    if not backend_online():
        print(f"VoiceStudio backend is not running at {BASE_URL}.")
        print("Start VoiceStudio first, then re-run this script.")
        return 1

    created = 0
    for lang, cues in STINGS.items():
        lang_dir = OUT_ROOT / lang
        lang_dir.mkdir(parents=True, exist_ok=True)
        for cue, line in cues.items():
            raw_wav = lang_dir / f"{cue}.raw.wav"
            out_ogg = lang_dir / f"{cue}.ogg"
            if synthesize(line, lang, raw_wav) and master_to_ogg(raw_wav, out_ogg):
                raw_wav.unlink(missing_ok=True)
                print(f"OK   {out_ogg}")
                created += 1
            else:
                raw_wav.unlink(missing_ok=True)
    print(f"Generated {created} mastered VoiceStudio announcer stings in {OUT_ROOT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
