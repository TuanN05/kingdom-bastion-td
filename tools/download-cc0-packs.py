"""
Downloads verified CC0 / Open-License 2D game asset packs (graphics + animated sprites + audio)
into d:\\kingdom-bastion-td\\assets-packs\\ for Kingdom Bastion TD.
"""

from __future__ import annotations

import os
import re
import sys
import urllib.request
import urllib.parse
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACKS_DIR = ROOT / "assets-packs"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) KingdomBastionTD-AssetDownloader/1.0"

KENNEY_SLUGS = [
    "medieval-rts",
    "tiny-battle",
    "tiny-dungeon",
    "rpg-audio",
    "impact-sounds",
    "interface-sounds",
]

OGA_PAGES = [
    # CC0 Medieval / Fantasy BGM
    ("music", "town-theme-rpg", "https://opengameart.org/content/town-theme-rpg"),
    ("music", "battle-theme-a", "https://opengameart.org/content/battle-theme-a"),
    ("music", "boss-battle-music", "https://opengameart.org/content/boss-battle-music"),
    ("music", "victory", "https://opengameart.org/content/victory-fanfare"),
    ("music", "medieval-town", "https://opengameart.org/content/medieval-the-old-tower-inn"),
    ("music", "fantasy-orchestral", "https://opengameart.org/content/fantasy-orchestral-theme"),
    # CC0 / CC-BY Animated 2D Fantasy Spritesheets
    ("sprites", "dungeon-crawl-32x32", "https://opengameart.org/content/dungeon-crawl-32x32-tiles-supplemental"),
    ("sprites", "mini-knight-animated", "https://opengameart.org/content/mini-knight-with-animations"),
    ("sprites", "goblin-animated", "https://opengameart.org/content/goblin-1"),
    ("sprites", "orc-animated", "https://opengameart.org/content/orc-0"),
    ("sprites", "skeleton-animated", "https://opengameart.org/content/animated-skeleton"),
    ("sprites", "bat-flying", "https://opengameart.org/content/bat-sprite"),
    ("sprites", "dragon-animated", "https://opengameart.org/content/flying-dragon-rework"),
    ("sprites", "wizard-animated", "https://opengameart.org/content/animated-wizard"),
    ("sprites", "archer-animated", "https://opengameart.org/content/animated-archer"),
    ("sprites", "rpg-characters", "https://opengameart.org/content/twelve-16x18-rpg-sprites-plus-base"),
    ("sprites", "fantasy-enemies-pack", "https://opengameart.org/content/16x16-fantasy-rpg-characters"),
    ("sprites", "explosion-anim", "https://opengameart.org/content/explosion-sheet"),
    ("sprites", "magic-effects", "https://opengameart.org/content/spell-effects"),
]


def fetch_bytes(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def download_file(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"  [cached] {dest.relative_to(ROOT)} ({dest.stat().st_size:,} bytes)")
        return dest
    data = fetch_bytes(url, timeout=60)
    dest.write_bytes(data)
    print(f"  [saved]  {dest.relative_to(ROOT)} ({len(data):,} bytes)")
    return dest


def extract_zip(zip_path: Path, extract_dir: Path) -> None:
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(extract_dir)
    print(f"  [unzip]  -> {extract_dir.relative_to(ROOT)}")


def download_kenney() -> None:
    print("=== Downloading Kenney.nl CC0 Packs ===")
    for slug in KENNEY_SLUGS:
        page_url = f"https://kenney.nl/assets/{slug}"
        print(f"\n[Kenney] {slug} ({page_url})")
        try:
            html = fetch_bytes(page_url).decode("utf-8", errors="ignore")
            matches = re.findall(r'https://kenney\.nl/media/pages/assets/[^"\']+\.zip', html)
            if not matches:
                # Fallback relative path match
                rel = re.findall(r'href=["\']([^"\']*\.zip)["\']', html)
                matches = [urllib.parse.urljoin(page_url, r) for r in rel]
            if not matches:
                print(f"  [warn] No .zip link found on {page_url}")
                continue
            zip_url = matches[0]
            zip_name = Path(urllib.parse.urlparse(zip_url).path).name
            out_dir = PACKS_DIR / "kenney" / slug
            zip_path = download_file(zip_url, out_dir / zip_name)
            extract_zip(zip_path, out_dir / "extracted")
        except Exception as exc:
            print(f"  [error] {slug}: {exc}")


def download_oga() -> None:
    print("\n=== Downloading OpenGameArt.org Assets ===")
    for category, name, page_url in OGA_PAGES:
        print(f"\n[OGA/{category}] {name} ({page_url})")
        try:
            html = fetch_bytes(page_url).decode("utf-8", errors="ignore")
            # Extract license text
            lic_match = re.findall(r'licenses/([^/"\']+)', html)
            lic_summary = ", ".join(sorted(set(lic_match))) if lic_match else "unknown"
            # Find attached download files
            file_urls = re.findall(
                r'https://opengameart\.org/sites/default/files/[^"\'<>\s]+', html
            )
            # Filter out preview thumbnails in /styles/
            clean_urls = []
            seen = set()
            for u in file_urls:
                if "/styles/" in u:
                    continue
                if u.lower().endswith((".png", ".zip", ".ogg", ".mp3", ".wav", ".flac")):
                    if u not in seen:
                        seen.add(u)
                        clean_urls.append(u)
            if not clean_urls:
                print(f"  [warn] No downloadable media found (license: {lic_summary})")
                continue
            print(f"  [license] {lic_summary} | {len(clean_urls)} file(s)")
            out_dir = PACKS_DIR / "opengameart" / category / name
            out_dir.mkdir(parents=True, exist_ok=True)
            (out_dir / "SOURCE.txt").write_text(
                f"Source: {page_url}\nLicense tokens: {lic_summary}\n", encoding="utf-8"
            )
            for u in clean_urls[:6]:
                fname = urllib.parse.unquote(Path(urllib.parse.urlparse(u).path).name)
                dest = download_file(u, out_dir / fname)
                if dest.suffix.lower() == ".zip":
                    try:
                        extract_zip(dest, out_dir / "extracted")
                    except Exception as zerr:
                        print(f"  [warn] unzip failed for {fname}: {zerr}")
        except Exception as exc:
            print(f"  [error] {name}: {exc}")


def main() -> int:
    PACKS_DIR.mkdir(parents=True, exist_ok=True)
    download_kenney()
    download_oga()
    print("\n=== Download Summary ===")
    total_files = sum(1 for p in PACKS_DIR.rglob("*") if p.is_file())
    total_bytes = sum(p.stat().st_size for p in PACKS_DIR.rglob("*") if p.is_file())
    print(f"Saved to {PACKS_DIR}: {total_files} files ({total_bytes / (1024*1024):.2f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
