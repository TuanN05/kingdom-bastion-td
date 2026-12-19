"""
Downloads Part 2 of CC0 / CC-BY animated spritesheets (Calciumtrice matching fantasy set)
and Kenney.nl CC0 packs (medieval-rts towers + rpg-audio + impact-sounds + interface-sounds)
into d:\\kingdom-bastion-td\\assets-packs\\.
"""

from __future__ import annotations

import re
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACKS_DIR = ROOT / "assets-packs"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"

KENNEY_SLUGS = [
    "medieval-rts",
    "rpg-audio",
    "impact-sounds",
    "interface-sounds",
    "tower-defense-top-down",
]

OGA_CALCIUMTRICE_AND_EXTRA = [
    ("sprites", "calc-warrior", "https://opengameart.org/content/animated-warrior"),
    ("sprites", "calc-ranger", "https://opengameart.org/content/animated-ranger"),
    ("sprites", "calc-cleric", "https://opengameart.org/content/animated-cleric"),
    ("sprites", "calc-rogue", "https://opengameart.org/content/animated-rogue"),
    ("sprites", "calc-orc", "https://opengameart.org/content/animated-orc"),
    ("sprites", "calc-minotaur", "https://opengameart.org/content/animated-minotaur"),
    ("sprites", "calc-slime", "https://opengameart.org/content/animated-slime"),
    ("sprites", "calc-golem", "https://opengameart.org/content/animated-golem"),
    ("sprites", "calc-knight", "https://opengameart.org/content/animated-knight"),
    ("sprites", "calc-goblin", "https://opengameart.org/content/animated-goblin"),
    ("sprites", "calc-shaman", "https://opengameart.org/content/animated-shaman"),
    ("sprites", "calc-necromancer", "https://opengameart.org/content/animated-necromancer"),
    ("sprites", "calc-wolf", "https://opengameart.org/content/animated-wolf"),
    ("sprites", "calc-harpy", "https://opengameart.org/content/animated-harpy"),
    ("sprites", "oga-towers-1", "https://opengameart.org/content/tower-defense-prototyping-assets-4-mages-some-enemies-a-tileset"),
    ("sprites", "oga-medieval-towers", "https://opengameart.org/content/medieval-rts-120"),
    ("music", "defeat-theme", "https://opengameart.org/content/game-over-theme-ii"),
]


def fetch_bytes(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def download_file(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"  [cached] {dest.relative_to(ROOT)} ({dest.stat().st_size:,} bytes)", flush=True)
        return dest
    data = fetch_bytes(url, timeout=60)
    dest.write_bytes(data)
    print(f"  [saved]  {dest.relative_to(ROOT)} ({len(data):,} bytes)", flush=True)
    return dest


def extract_zip(zip_path: Path, extract_dir: Path) -> None:
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(extract_dir)
    print(f"  [unzip]  -> {extract_dir.relative_to(ROOT)}", flush=True)


def download_kenney() -> None:
    print("=== Downloading Kenney.nl CC0 Packs ===", flush=True)
    for slug in KENNEY_SLUGS:
        page_url = f"https://kenney.nl/assets/{slug}"
        print(f"\n[Kenney] {slug}", flush=True)
        try:
            html = fetch_bytes(page_url).decode("utf-8", errors="ignore")
            # Find ANY zip link (kenney.nl/media/..., kenney.nl/content/..., data.kenney.nl/..., etc.)
            zip_links = re.findall(r'https?://[^"\'\s<>]+\.zip', html)
            if not zip_links:
                rel = re.findall(r'href=["\']([^"\']*\.zip[^"\']*)["\']', html)
                zip_links = [urllib.parse.urljoin(page_url, r) for r in rel]
            if not zip_links:
                # Print sample download hrefs for debugging
                dl = re.findall(r'href=["\']([^"\']*download[^"\']*)["\']', html, re.I)
                print(f"  [warn] No .zip found. Download hrefs: {dl[:5]}", flush=True)
                continue
            zip_url = zip_links[0]
            print(f"  [url] {zip_url}", flush=True)
            zip_name = Path(urllib.parse.urlparse(zip_url).path).name or f"{slug}.zip"
            out_dir = PACKS_DIR / "kenney" / slug
            zip_path = download_file(zip_url, out_dir / zip_name)
            extract_zip(zip_path, out_dir / "extracted")
        except Exception as exc:
            print(f"  [error] {slug}: {exc}", flush=True)


def download_calciumtrice_user_list() -> list[tuple[str, str, str]]:
    """Discover all Calciumtrice animated spritesheets from their OpenGameArt profile."""
    extra = []
    try:
        html = fetch_bytes("https://opengameart.org/users/calciumtrice").decode("utf-8", errors="ignore")
        links = re.findall(r'href="(/content/[^"]+)"', html)
        seen = set()
        for path in links:
            if path in seen:
                continue
            seen.add(path)
            slug = path.split("/content/")[-1]
            if any(k in slug.lower() for k in ("sprite", "animated", "hero", "monster", "goblin", "orc", "knight", "ranger", "cleric", "rogue", "minotaur", "warrior", "wizard", "skeleton", "slime", "dragon", "wolf")):
                extra.append(("sprites", f"calc-{slug[:28]}", f"https://opengameart.org{path}"))
        print(f"[Discovery] Found {len(extra)} Calciumtrice pages", flush=True)
    except Exception as exc:
        print(f"[Discovery warn] {exc}", flush=True)
    return extra


def download_oga() -> None:
    print("\n=== Downloading Calciumtrice & OGA Animated Sprites ===", flush=True)
    all_pages = list(OGA_CALCIUMTRICE_AND_EXTRA) + download_calciumtrice_user_list()
    seen_urls = set()
    for category, name, page_url in all_pages:
        if page_url in seen_urls:
            continue
        seen_urls.add(page_url)
        print(f"\n[OGA/{category}] {name} ({page_url})", flush=True)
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
                if any(bad in low for bad in ("cc0.png", "cc-by.png", "cc-by-sa.png", "gpl.png", "oga-by.png", "logo_")):
                    continue
                if low.endswith((".png", ".zip", ".ogg", ".mp3", ".wav")):
                    if u not in seen:
                        seen.add(u)
                        clean_urls.append(u)
            if not clean_urls:
                print(f"  [skip] No media files", flush=True)
                continue
            print(f"  [license] {lic_summary} | {len(clean_urls)} file(s)", flush=True)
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
                        print(f"  [warn] unzip failed for {fname}: {zerr}", flush=True)
        except Exception as exc:
            print(f"  [error] {name}: {exc}", flush=True)


def main() -> int:
    download_kenney()
    download_oga()
    print("\n=== Part 2 Complete ===", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
