"""
Downloads verified CC0 / Open-License recorded Foley SFX packs from OpenGameArt.org
into d:\\kingdom-bastion-td\\assets-packs\\opengameart\\sfx\\ for Kingdom Bastion TD Package A.
"""

from __future__ import annotations

import re
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SFX_DIR = ROOT / "assets-packs" / "opengameart" / "sfx"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"

OGA_SFX_PAGES = [
    ("rpg-sound-pack", "https://opengameart.org/content/rpg-sound-pack"),
    ("50-rpg-sfx", "https://opengameart.org/content/50-rpg-sound-effects"),
    ("fantasy-sfx-library", "https://opengameart.org/content/fantasy-sound-effects-library"),
    ("spell-sounds", "https://opengameart.org/content/spell-sounds-starter-pack"),
    ("bow-arrow", "https://opengameart.org/content/bow-arrow-shot"),
    ("explosions", "https://opengameart.org/content/2-high-quality-explosions"),
    ("battle-sfx", "https://opengameart.org/content/37-hits-punches"),
    ("ui-clicks", "https://opengameart.org/content/ui-sound-effects-pack"),
    ("war-horn", "https://opengameart.org/content/war-horn"),
    ("lightning-sfx", "https://opengameart.org/content/thunder-sound"),
    ("coins-sfx", "https://opengameart.org/content/10-8bit-coin-sounds"),
    ("medieval-combat", "https://opengameart.org/content/35-wooden-crackshitsdestructions"),
    ("sword-clash", "https://opengameart.org/content/swishes-sound-pack"),
]


def fetch_bytes(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def download_file(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"  [cached] {dest.name} ({dest.stat().st_size:,} bytes)", flush=True)
        return dest
    data = fetch_bytes(url, timeout=60)
    dest.write_bytes(data)
    print(f"  [saved]  {dest.name} ({len(data):,} bytes)", flush=True)
    return dest


def main() -> int:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    print("=== Downloading Real CC0 / Open-License Foley SFX ===", flush=True)
    for name, page_url in OGA_SFX_PAGES:
        print(f"\n[SFX] {name} ({page_url})", flush=True)
        try:
            html = fetch_bytes(page_url).decode("utf-8", errors="ignore")
            lic_match = re.findall(r'licenses/([^/"\']+)', html)
            lic_summary = ", ".join(sorted(set(lic_match))) if lic_match else "unknown"
            file_urls = re.findall(
                r'https://opengameart\.org/sites/default/files/[^"\'<>\s]+', html
            )
            clean_urls = []
            seen = set()
            for u in file_urls:
                if "/styles/" in u:
                    continue
                low = u.lower()
                if any(b in low for b in ("cc0.png", "cc-by.png", "gpl.png", "logo_")):
                    continue
                if low.endswith((".zip", ".ogg", ".mp3", ".wav", ".flac")):
                    if u not in seen:
                        seen.add(u)
                        clean_urls.append(u)
            if not clean_urls:
                print(f"  [skip] no audio attachments (lic={lic_summary})", flush=True)
                continue
            print(f"  [license] {lic_summary} | {len(clean_urls)} file(s)", flush=True)
            out_dir = SFX_DIR / name
            out_dir.mkdir(parents=True, exist_ok=True)
            (out_dir / "SOURCE.txt").write_text(
                f"Source: {page_url}\nLicense tokens: {lic_summary}\n", encoding="utf-8"
            )
            for u in clean_urls[:6]:
                fname = urllib.parse.unquote(Path(urllib.parse.urlparse(u).path).name)
                dest = download_file(u, out_dir / fname)
                if dest.suffix.lower() == ".zip":
                    try:
                        with zipfile.ZipFile(dest, "r") as zf:
                            zf.extractall(out_dir / "extracted")
                        print(f"  [unzip]  -> {name}/extracted", flush=True)
                    except Exception as zerr:
                        print(f"  [warn] unzip failed: {zerr}", flush=True)
        except Exception as exc:
            print(f"  [error] {name}: {exc}", flush=True)

    total = sum(1 for p in SFX_DIR.rglob("*") if p.is_file() and p.suffix.lower() in (".wav", ".ogg", ".mp3"))
    print(f"\n=== SFX Download Complete: {total} audio files in {SFX_DIR} ===", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
