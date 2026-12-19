#!/usr/bin/env python3
"""
Kingdom Bastion TD — Real Open-License Asset Pack Importer & Processor
Processes verified CC0 / CC-BY 3.0 packs from `assets-packs/` into crisp,
game-ready animated spritesheets, Kenney Medieval RTS towers, biome maps,
Dungeon Crawl icons/projectiles, and orchestral OGG BGM in `apps/client/public/assets/`.

Strict output scope: apps/client/public/assets/**
"""

from __future__ import annotations

import json
import math
import random
import re
import shutil
import wave
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT_DIR = Path(__file__).resolve().parent.parent
PACKS_DIR = ROOT_DIR / "assets-packs" / "opengameart"
SPRITES_PACK = PACKS_DIR / "sprites"
MUSIC_PACK = PACKS_DIR / "music"
KENNEY_RETINA = SPRITES_PACK / "oga-medieval-towers" / "extracted" / "PNG" / "Retina"
DCSS_FULL = SPRITES_PACK / "dungeon-crawl-32x32" / "extracted" / "Dungeon Crawl Stone Soup Full"

ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"
INK = (32, 24, 24, 255)


# =============================================================================
# Image / Color Processing Utilities
# =============================================================================

def clamp(v: float, lo: float = 0.0, hi: float = 255.0) -> int:
    return int(max(lo, min(hi, round(v))))


def load_rgba(path: Path) -> Image.Image:
    return Image.open(path).convert("RGBA")


def tint_rgba(
    img: Image.Image,
    hue_shift_deg: float = 0.0,
    sat_mult: float = 1.0,
    val_mult: float = 1.0,
    color_blend: Optional[Tuple[int, int, int, float]] = None,
    alpha_mult: float = 1.0,
) -> Image.Image:
    """Adjusts HSV and optional tint color while preserving exact pixel alpha."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    rgb = arr[:, :, :3]
    alpha = arr[:, :, 3]

    if hue_shift_deg != 0.0 or sat_mult != 1.0 or val_mult != 1.0:
        hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
        hsv[:, :, 0] = (hsv[:, :, 0] + hue_shift_deg / 2.0) % 180.0
        hsv[:, :, 1] = np.clip(hsv[:, :, 1] * sat_mult, 0, 255)
        hsv[:, :, 2] = np.clip(hsv[:, :, 2] * val_mult, 0, 255)
        rgb = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)

    if color_blend is not None:
        r, g, b, amt = color_blend
        target = np.array([r, g, b], dtype=np.float32)
        rgb = np.clip(rgb.astype(np.float32) * (1.0 - amt) + target * amt, 0, 255).astype(np.uint8)

    if alpha_mult != 1.0:
        alpha = np.clip(alpha.astype(np.float32) * alpha_mult, 0, 255).astype(np.uint8)

    out = np.dstack([rgb, alpha])
    return Image.fromarray(out, mode="RGBA")


def recolor_hue_range(
    img: Image.Image,
    h_min_deg: float,
    h_max_deg: float,
    target_h_deg: float,
    sat_min: int = 35,
    sat_mult: float = 1.0,
    val_mult: float = 1.0,
) -> Image.Image:
    """Selectively recolors pixels within [h_min_deg, h_max_deg] (0..360) preserving skin/stone/wood."""
    arr = np.array(img.convert("RGBA"), dtype=np.uint8)
    rgb = arr[:, :, :3]
    alpha = arr[:, :, 3]
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    h_deg = hsv[:, :, 0] * 2.0
    if h_min_deg <= h_max_deg:
        mask = (h_deg >= h_min_deg) & (h_deg <= h_max_deg) & (hsv[:, :, 1] >= sat_min)
    else:
        mask = ((h_deg >= h_min_deg) | (h_deg <= h_max_deg)) & (hsv[:, :, 1] >= sat_min)
    hsv[:, :, 0] = np.where(mask, (target_h_deg / 2.0) % 180.0, hsv[:, :, 0])
    hsv[:, :, 1] = np.where(mask, np.clip(hsv[:, :, 1] * sat_mult, 0, 255), hsv[:, :, 1])
    hsv[:, :, 2] = np.where(mask, np.clip(hsv[:, :, 2] * val_mult, 0, 255), hsv[:, :, 2])
    rgb_out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)
    return Image.fromarray(np.dstack([rgb_out, alpha]), mode="RGBA")


def add_subtle_glow_to_sheet(
    sheet: Image.Image,
    fw: int,
    fh: int,
    glow_rgb: Tuple[int, int, int],
    strength: float = 0.32,
) -> Image.Image:
    """Adds a subtle faction/boss aura behind each non-empty frame without bleeding across cells."""
    cols = sheet.width // fw
    rows = sheet.height // fh
    out = Image.new("RGBA", sheet.size, (0, 0, 0, 0))
    for r in range(rows):
        for c in range(cols):
            cell = sheet.crop((c * fw, r * fh, (c + 1) * fw, (r + 1) * fh))
            arr = np.array(cell)
            if arr[:, :, 3].max() < 20:
                continue
            a = arr[:, :, 3].astype(np.float32) / 255.0
            blur = cv2.GaussianBlur(a, (0, 0), sigmaX=max(2.0, fw * 0.06))
            aura = np.zeros((fh, fw, 4), dtype=np.uint8)
            aura[:, :, 0] = glow_rgb[0]
            aura[:, :, 1] = glow_rgb[1]
            aura[:, :, 2] = glow_rgb[2]
            aura[:, :, 3] = np.clip(blur * 255.0 * strength, 0, 255).astype(np.uint8)
            comp = Image.alpha_composite(Image.fromarray(aura, "RGBA"), cell)
            out.paste(comp, (c * fw, r * fh))
    return out


def add_ground_shadow_to_sheet(sheet: Image.Image, fw: int, fh: int, flying: bool = False) -> Image.Image:
    """Adds a clean soft elliptical ground contact shadow at the base of each non-empty frame."""
    cols = sheet.width // fw
    rows = sheet.height // fh
    out = Image.new("RGBA", sheet.size, (0, 0, 0, 0))
    for r in range(rows):
        for c in range(cols):
            cell = sheet.crop((c * fw, r * fh, (c + 1) * fw, (r + 1) * fh))
            arr = np.array(cell)
            if arr[:, :, 3].max() < 20:
                continue
            # Skip full shadow on very last death frame if nearly flat
            ys = np.where(arr[:, :, 3] > 20)[0]
            sh = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
            sd = ImageDraw.Draw(sh)
            if flying:
                sd.ellipse((fw * 0.24, fh * 0.80, fw * 0.76, fh * 0.96), fill=(12, 10, 20, 68))
            else:
                bot = min(fh - 2, int(ys.max()) + 2)
                sd.ellipse((fw * 0.22, bot - fh * 0.14, fw * 0.78, min(fh - 1, bot + fh * 0.04)), fill=(14, 10, 20, 78))
            sh = sh.filter(ImageFilter.GaussianBlur(radius=max(1, fw // 32)))
            comp = Image.alpha_composite(sh, cell)
            out.paste(comp, (c * fw, r * fh))
    return out


def extract_calciumtrice_5rows(
    src_path: Path,
    start_row: int,
    src_fw: int,
    src_fh: int,
    dst_fw: int,
    dst_fh: int,
    scale_inner: float = 1.0,
    hue_shift: float = 0.0,
    sat_mult: float = 1.0,
    val_mult: float = 1.0,
    color_blend: Optional[Tuple[int, int, int, float]] = None,
    alpha_mult: float = 1.0,
    glow_rgb: Optional[Tuple[int, int, int]] = None,
    glow_strength: float = 0.30,
) -> Image.Image:
    """Crops 5 rows x 10 cols from a Calciumtrice sheet, upscales crisp nearest-neighbor, tints & centers."""
    src = load_rgba(src_path)
    crop = src.crop((0, start_row * src_fh, 10 * src_fw, (start_row + 5) * src_fh))
    crop = tint_rgba(crop, hue_shift, sat_mult, val_mult, color_blend, alpha_mult)

    out = Image.new("RGBA", (10 * dst_fw, 5 * dst_fh), (0, 0, 0, 0))
    inner_w = max(8, int(round(dst_fw * scale_inner)))
    inner_h = max(8, int(round(dst_fh * scale_inner)))
    for r in range(5):
        for c in range(10):
            frame = crop.crop((c * src_fw, r * src_fh, (c + 1) * src_fw, (r + 1) * src_fh))
            up = frame.resize((inner_w, inner_h), Image.Resampling.NEAREST)
            ox = (dst_fw - inner_w) // 2
            oy = dst_fh - inner_h  # Anchor feet to bottom
            out.alpha_composite(up, (c * dst_fw + ox, r * dst_fh + oy))

    if glow_rgb is not None:
        out = add_subtle_glow_to_sheet(out, dst_fw, dst_fh, glow_rgb, glow_strength)
    out = add_ground_shadow_to_sheet(out, dst_fw, dst_fh, flying=False)
    return out


def make_single_frame_portrait(sheet: Image.Image, fw: int, fh: int, frame_idx: int, out_size: Tuple[int, int]) -> Image.Image:
    """Extracts a clean preview portrait PNG from a spritesheet frame for React UI & fallback image keys."""
    cols = sheet.width // fw
    r, c = divmod(frame_idx, cols)
    frame = sheet.crop((c * fw, r * fh, (c + 1) * fw, (r + 1) * fh))
    # Crop tight bounding box with small padding, then fit cleanly into out_size
    bbox = frame.getbbox()
    if bbox:
        frame = frame.crop(bbox)
    canvas = Image.new("RGBA", out_size, (0, 0, 0, 0))
    scale = min((out_size[0] * 0.86) / max(1, frame.width), (out_size[1] * 0.86) / max(1, frame.height))
    nw, nh = max(1, int(round(frame.width * scale))), max(1, int(round(frame.height * scale)))
    # Preserve crisp pixel look for small sources, smooth LANCZOS for high-res sources
    resample = Image.Resampling.NEAREST if frame.width <= 96 else Image.Resampling.LANCZOS
    resized = frame.resize((nw, nh), resample)
    canvas.alpha_composite(resized, ((out_size[0] - nw) // 2, (out_size[1] - nh) // 2))
    return canvas


def build_animated_flying_sheet(
    src_path: Path,
    src_fw: int,
    src_fh: int,
    row_right: int,
    num_src_cols: int,
    dst_fw: int,
    dst_fh: int,
    resample=Image.Resampling.NEAREST,
    hue_shift: float = 0.0,
    sat_mult: float = 1.0,
    val_mult: float = 1.0,
    attack_tint: Tuple[int, int, int] = (255, 110, 40),
) -> Image.Image:
    """
    Builds a 4-col x 3-row (idle/walk, attack, death) smooth flapping sheet from a 3-frame or 4-frame flying sheet.
    Row 0 (0..3): smooth ping-pong wing flap (idle & walk)
    Row 1 (4..7): swoop attack lunge with fiery/crimson accent glow
    Row 2 (8..11): falling spin & fade death
    """
    src = tint_rgba(load_rgba(src_path), hue_shift, sat_mult, val_mult)
    raw_frames = [
        src.crop((c * src_fw, row_right * src_fh, (c + 1) * src_fw, (row_right + 1) * src_fh))
        for c in range(num_src_cols)
    ]
    # Build 4-frame smooth flap sequence
    if num_src_cols == 3:
        seq = [raw_frames[0], raw_frames[1], raw_frames[2], raw_frames[1]]
    else:
        seq = raw_frames[:4]

    def fit_cell(fr: Image.Image, dy: int = 0, dx: int = 0, rot: float = 0.0, alpha_m: float = 1.0) -> Image.Image:
        bbox = fr.getbbox()
        trimmed = fr.crop(bbox) if bbox else fr
        scale = min((dst_fw * 0.86) / max(1, trimmed.width), (dst_fh * 0.78) / max(1, trimmed.height))
        nw, nh = max(1, int(round(trimmed.width * scale))), max(1, int(round(trimmed.height * scale)))
        up = trimmed.resize((nw, nh), resample)
        if rot != 0.0:
            up = up.rotate(rot, resample=Image.Resampling.BICUBIC, expand=True)
        if alpha_m < 1.0:
            up = tint_rgba(up, alpha_mult=alpha_m)
        cell = Image.new("RGBA", (dst_fw, dst_fh), (0, 0, 0, 0))
        ox = (dst_fw - up.width) // 2 + dx
        oy = int((dst_fh * 0.82 - up.height) // 2) + dy
        cell.alpha_composite(up, (ox, oy))
        return cell

    sheet = Image.new("RGBA", (dst_fw * 4, dst_fh * 3), (0, 0, 0, 0))
    # Row 0: smooth hover/fly cycle
    bobs = [-3, 0, 3, 0]
    for c in range(4):
        sheet.paste(fit_cell(seq[c], dy=bobs[c]), (c * dst_fw, 0))
    # Row 1: attack swoop lunge
    lunges = [(0, -4, 0), (5, 3, -12), (8, 5, -16), (2, 0, -5)]
    for c in range(4):
        dx, dy, rot = lunges[c]
        cell = fit_cell(seq[c], dx=dx, dy=dy, rot=rot)
        if c in (1, 2):
            cell = tint_rgba(cell, color_blend=(attack_tint[0], attack_tint[1], attack_tint[2], 0.25))
        sheet.paste(cell, (c * dst_fw, dst_fh))
    # Row 2: death tumble & fade
    deaths = [(0, 2, -18, 0.90), (0, 8, -48, 0.68), (0, 14, -85, 0.42), (0, 18, -115, 0.16)]
    for c in range(4):
        dx, dy, rot, am = deaths[c]
        sheet.paste(fit_cell(seq[c], dx=dx, dy=dy, rot=rot, alpha_m=am), (c * dst_fw, dst_fh * 2))

    return add_ground_shadow_to_sheet(sheet, dst_fw, dst_fh, flying=True)


def build_animated_wolf_sheet(warg_path: Path, dst_fw: int = 64, dst_fh: int = 64) -> Image.Image:
    """
    Creates an 8x4 animated sheet (512x256, 64x64 frames) from CC0 Dungeon Crawl Warg (flipped facing right):
    Row 0 (0..3): breathing idle
    Row 1 (8..15): fast bounding sprint stride
    Row 2 (16..21): fierce bite lunge + crimson claw swipe
    Row 3 (24..29): defeat collapse & fade
    """
    base = ImageOps.mirror(load_rgba(warg_path))  # Face right cleanly
    bbox = base.getbbox()
    if bbox:
        base = base.crop(bbox)

    sheet = Image.new("RGBA", (dst_fw * 8, dst_fh * 4), (0, 0, 0, 0))

    def place(sx: float, sy: float, dx: int, dy: int, rot: float = 0.0, alpha_m: float = 1.0, swipe: bool = False) -> Image.Image:
        tw = max(8, int(round(dst_fw * 0.72 * sx)))
        th = max(8, int(round(dst_fh * 0.72 * sy)))
        sp = base.resize((tw, th), Image.Resampling.NEAREST)
        if rot != 0.0:
            sp = sp.rotate(rot, resample=Image.Resampling.NEAREST, expand=True)
        if alpha_m < 1.0:
            sp = tint_rgba(sp, alpha_mult=alpha_m)
        cell = Image.new("RGBA", (dst_fw, dst_fh), (0, 0, 0, 0))
        ox = (dst_fw - sp.width) // 2 + dx
        oy = dst_fh - sp.height - 6 + dy
        cell.alpha_composite(sp, (ox, oy))
        if swipe:
            d = ImageDraw.Draw(cell)
            d.arc((dst_fw * 0.56, dst_fh * 0.24, dst_fw * 0.96, dst_fh * 0.72), start=290, end=65, fill=(255, 220, 180, 230), width=3)
            d.arc((dst_fw * 0.62, dst_fh * 0.30, dst_fw * 0.98, dst_fh * 0.76), start=295, end=60, fill=(255, 92, 72, 220), width=2)
        return cell

    # Row 0: idle (4 frames)
    for c, (sx, sy) in enumerate([(1.0, 1.0), (1.03, 0.97), (1.0, 1.0), (0.98, 1.03)]):
        sheet.paste(place(sx, sy, 0, 0), (c * dst_fw, 0))
    # Row 1: bounding sprint walk (8 frames)
    strides = [
        (1.06, 0.92, -2, 0, 4),
        (1.12, 0.88, 1, -4, -6),
        (1.08, 0.94, 3, -7, -10),
        (1.00, 1.02, 2, -5, -4),
        (0.94, 1.06, 0, -1, 4),
        (1.04, 0.94, -2, 0, 8),
        (1.10, 0.90, 0, -3, 0),
        (1.02, 0.98, -1, -1, 2),
    ]
    for c, (sx, sy, dx, dy, rot) in enumerate(strides):
        sheet.paste(place(sx, sy, dx, dy, rot), (c * dst_fw, dst_fh))
    # Row 2: lunge bite attack (6 frames)
    attacks = [
        (0.92, 1.06, -4, 0, 10, False),
        (0.96, 1.02, -5, -2, 14, False),
        (1.16, 0.88, 5, -5, -14, True),
        (1.14, 0.90, 7, -3, -10, True),
        (1.04, 0.96, 3, 0, -4, False),
        (1.00, 1.00, 0, 0, 0, False),
    ]
    for c, (sx, sy, dx, dy, rot, sw) in enumerate(attacks):
        sheet.paste(place(sx, sy, dx, dy, rot, swipe=sw), (c * dst_fw, dst_fh * 2))
    # Row 3: collapse death (6 frames)
    deaths = [
        (1.0, 1.0, -2, -2, 15, 1.0),
        (1.05, 0.85, -3, 2, 35, 0.92),
        (1.10, 0.65, -2, 6, 65, 0.78),
        (1.12, 0.48, 0, 9, 85, 0.58),
        (1.14, 0.36, 0, 11, 90, 0.34),
        (1.14, 0.28, 0, 12, 90, 0.14),
    ]
    for c, (sx, sy, dx, dy, rot, am) in enumerate(deaths):
        sheet.paste(place(sx, sy, dx, dy, rot, alpha_m=am), (c * dst_fw, dst_fh * 3))

    return add_ground_shadow_to_sheet(sheet, dst_fw, dst_fh, flying=False)


def build_animated_golem_sheet(statue_path: Path, dst_fw: int = 80, dst_fh: int = 80) -> Image.Image:
    """Processes Calciumtrice's 8x4 (512x256, 64x64) living stone statue into 80x80 arcane golem."""
    src = load_rgba(statue_path)
    src = tint_rgba(src, hue_shift_deg=12, sat_mult=1.25, val_mult=0.96, color_blend=(132, 168, 198, 0.14))
    out = Image.new("RGBA", (dst_fw * 8, dst_fh * 4), (0, 0, 0, 0))
    for r in range(4):
        for c in range(8):
            cell = src.crop((c * 64, r * 64, (c + 1) * 64, (r + 1) * 64))
            if np.array(cell)[:, :, 3].max() < 20:
                continue
            up = cell.resize((dst_fw, dst_fh), Image.Resampling.NEAREST)
            out.paste(up, (c * dst_fw, r * dst_fh))
    out = add_subtle_glow_to_sheet(out, dst_fw, dst_fh, (90, 215, 255), 0.28)
    return add_ground_shadow_to_sheet(out, dst_fw, dst_fh, flying=False)


# =============================================================================
# 1. BUILD ALL ANIMATED UNIT/HERO/VFX SPRITESHEETS + PORTRAITS
# =============================================================================

CALC_ANIMS = {
    "idle": {"start": 0, "end": 9, "frameRate": 8, "repeat": -1},
    "gesture": {"start": 10, "end": 19, "frameRate": 10, "repeat": 0},
    "walk": {"start": 20, "end": 29, "frameRate": 12, "repeat": -1},
    "attack": {"start": 30, "end": 39, "frameRate": 14, "repeat": 0},
    "death": {"start": 40, "end": 49, "frameRate": 12, "repeat": 0},
}


def build_all_spritesheets() -> Dict[str, dict]:
    sheets_dir = ASSETS_DIR / "sheets"
    units_dir = ASSETS_DIR / "units"
    sheets_dir.mkdir(parents=True, exist_ok=True)
    units_dir.mkdir(parents=True, exist_ok=True)

    warrior_p = SPRITES_PACK / "calc-warrior" / "warrior spritesheet calciumtrice.png"
    ranger_p = SPRITES_PACK / "calc-ranger" / "ranger spritesheet calciumtrice_0.png"
    cleric_p = SPRITES_PACK / "calc-cleric" / "cleric spritesheet calciumtrice_0.png"
    rogue_p = SPRITES_PACK / "calc-rogue" / "rogue spritesheet calciumtrice_0.png"
    wizard_p = SPRITES_PACK / "wizard-animated" / "wizard spritesheet calciumtrice.png"
    skel_p = SPRITES_PACK / "skeleton-animated" / "skeleton spritesheet calciumtrice.png"
    mino_p = SPRITES_PACK / "calc-minotaur" / "minotaur spritesheet calciumtrice.png"
    statue_p = SPRITES_PACK / "calc-animated-statue" / "statue spritesheet.png"
    bat_p = SPRITES_PACK / "bat-flying" / "bat_red-48x64_0.png"
    dragon_p = SPRITES_PACK / "dragon-animated" / "extracted" / "PNG" / "191x161" / "flying_dragon-red-RGB.png"
    warg_p = DCSS_FULL / "monster" / "animals" / "warg.png"
    boom_p = SPRITES_PACK / "explosion-anim" / "boom3.png"

    spritesheets_meta: Dict[str, dict] = {}

    def register(
        key: str,
        sheet_filename: str,
        unit_filename: Optional[str],
        sheet_img: Image.Image,
        fw: int,
        fh: int,
        anims: dict,
        portrait_frame: int = 0,
        portrait_size: Tuple[int, int] = (96, 96),
    ):
        sheet_path = sheets_dir / sheet_filename
        sheet_img.save(sheet_path, format="PNG", optimize=True)
        spritesheets_meta[key] = {
            "url": f"/assets/sheets/{sheet_filename}",
            "frameWidth": fw,
            "frameHeight": fh,
            "anims": anims,
        }
        if unit_filename:
            portrait = make_single_frame_portrait(sheet_img, fw, fh, portrait_frame, portrait_size)
            portrait.save(units_dir / unit_filename, format="PNG", optimize=True)

    # --- Heroes (2) ---
    register(
        "hero.sir_roland", "hero_sir_roland.png", "hero_sir_roland.png",
        extract_calciumtrice_5rows(
            warrior_p, 0, 32, 32, 64, 64,
            hue_shift=22, sat_mult=1.25, val_mult=1.12,
            color_blend=(74, 138, 232, 0.22),
            glow_rgb=(255, 214, 92), glow_strength=0.38,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "hero.lyra", "hero_lyra.png", "hero_lyra.png",
        extract_calciumtrice_5rows(
            ranger_p, 5, 32, 32, 64, 64,
            hue_shift=8, sat_mult=1.22, val_mult=1.08,
            glow_rgb=(110, 232, 255), glow_strength=0.35,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )

    # --- Allies (4) ---
    register(
        "ally.soldier", "ally_soldier.png", "ally_soldier.png",
        extract_calciumtrice_5rows(
            warrior_p, 0, 32, 32, 64, 64,
            hue_shift=0, sat_mult=1.05, val_mult=1.06,
            color_blend=(68, 126, 214, 0.16),
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "ally.paladin", "ally_paladin.png", "ally_paladin.png",
        extract_calciumtrice_5rows(
            cleric_p, 0, 32, 32, 64, 64,
            sat_mult=1.15, val_mult=1.08,
            color_blend=(255, 226, 132, 0.14),
            glow_rgb=(255, 224, 118), glow_strength=0.32,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "ally.assassin", "ally_assassin.png", "ally_assassin.png",
        extract_calciumtrice_5rows(
            rogue_p, 5, 32, 32, 64, 64,
            hue_shift=-12, sat_mult=1.25, val_mult=0.96,
            color_blend=(88, 64, 152, 0.18),
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "ally.militia", "ally_militia.png", "ally_militia.png",
        add_ground_shadow_to_sheet(
            recolor_hue_range(
                extract_calciumtrice_5rows(ranger_p, 0, 32, 32, 64, 64),
                70, 175, target_h_deg=216, sat_mult=1.25, val_mult=1.05,
            ),
            64, 64, flying=False,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )

    # --- Enemies (11) ---
    register(
        "enemy.goblin", "enemy_goblin.png", "enemy_goblin.png",
        extract_calciumtrice_5rows(
            rogue_p, 0, 32, 32, 64, 64,
            scale_inner=0.86,
            hue_shift=72, sat_mult=1.55, val_mult=1.06,
            color_blend=(94, 176, 62, 0.30),
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "enemy.wolf", "enemy_wolf.png", "enemy_wolf.png",
        build_animated_wolf_sheet(warg_p, 64, 64),
        64, 64,
        {
            "idle": {"start": 0, "end": 3, "frameRate": 6, "repeat": -1},
            "walk": {"start": 8, "end": 15, "frameRate": 14, "repeat": -1},
            "attack": {"start": 16, "end": 21, "frameRate": 14, "repeat": 0},
            "death": {"start": 24, "end": 29, "frameRate": 12, "repeat": 0},
        },
        portrait_frame=0,
    )
    register(
        "enemy.orc_knight", "enemy_orc_knight.png", "enemy_orc_knight.png",
        extract_calciumtrice_5rows(
            mino_p, 0, 48, 48, 72, 72,
            hue_shift=58, sat_mult=1.35, val_mult=0.95,
            color_blend=(78, 134, 64, 0.24),
        ),
        72, 72, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "enemy.golem", "enemy_golem.png", "enemy_golem.png",
        build_animated_golem_sheet(statue_p, 80, 80),
        80, 80,
        {
            "idle": {"start": 0, "end": 3, "frameRate": 6, "repeat": -1},
            "walk": {"start": 8, "end": 15, "frameRate": 10, "repeat": -1},
            "attack": {"start": 16, "end": 20, "frameRate": 10, "repeat": 0},
            "death": {"start": 24, "end": 29, "frameRate": 10, "repeat": 0},
        },
        portrait_frame=0,
    )
    register(
        "enemy.dark_acolyte", "enemy_dark_acolyte.png", "enemy_dark_acolyte.png",
        add_subtle_glow_to_sheet(
            recolor_hue_range(
                extract_calciumtrice_5rows(wizard_p, 5, 32, 32, 64, 64, val_mult=0.92),
                110, 210, target_h_deg=278, sat_mult=1.45, val_mult=0.82,
            ),
            64, 64, (196, 86, 255), 0.30,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "enemy.wraith", "enemy_wraith.png", "enemy_wraith.png",
        extract_calciumtrice_5rows(
            skel_p, 0, 32, 32, 64, 64,
            sat_mult=1.3, val_mult=1.05,
            color_blend=(96, 226, 255, 0.48),
            alpha_mult=0.88,
            glow_rgb=(104, 240, 255), glow_strength=0.45,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "enemy.harpy", "enemy_harpy.png", "enemy_harpy.png",
        build_animated_flying_sheet(
            bat_p, 48, 64, row_right=1, num_src_cols=3,
            dst_fw=64, dst_fh=64, resample=Image.Resampling.NEAREST,
            sat_mult=1.18, val_mult=1.06,
        ),
        64, 64,
        {
            "idle": {"start": 0, "end": 3, "frameRate": 10, "repeat": -1},
            "walk": {"start": 0, "end": 3, "frameRate": 12, "repeat": -1},
            "attack": {"start": 4, "end": 7, "frameRate": 14, "repeat": 0},
            "death": {"start": 8, "end": 11, "frameRate": 10, "repeat": 0},
        },
        portrait_frame=1,
    )
    register(
        "enemy.wyvern", "enemy_wyvern.png", "enemy_wyvern.png",
        build_animated_flying_sheet(
            dragon_p, 191, 161, row_right=1, num_src_cols=3,
            dst_fw=96, dst_fh=84, resample=Image.Resampling.LANCZOS,
            sat_mult=1.15, val_mult=1.05,
        ),
        96, 84,
        {
            "idle": {"start": 0, "end": 3, "frameRate": 8, "repeat": -1},
            "walk": {"start": 0, "end": 3, "frameRate": 10, "repeat": -1},
            "attack": {"start": 4, "end": 7, "frameRate": 12, "repeat": 0},
            "death": {"start": 8, "end": 11, "frameRate": 10, "repeat": 0},
        },
        portrait_frame=0,
    )
    register(
        "enemy.shaman", "enemy_shaman.png", "enemy_shaman.png",
        extract_calciumtrice_5rows(
            wizard_p, 0, 32, 32, 64, 64,
            hue_shift=-18, sat_mult=1.35, val_mult=1.02,
            color_blend=(68, 178, 94, 0.24),
            glow_rgb=(98, 244, 132), glow_strength=0.28,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "enemy.necromancer", "enemy_necromancer.png", "enemy_necromancer.png",
        extract_calciumtrice_5rows(
            cleric_p, 5, 32, 32, 64, 64,
            hue_shift=-120, sat_mult=1.35, val_mult=0.72,
            color_blend=(64, 38, 108, 0.42),
            glow_rgb=(132, 255, 168), glow_strength=0.34,
        ),
        64, 64, CALC_ANIMS, portrait_frame=0,
    )
    register(
        "enemy.boss_warlord", "enemy_boss_warlord.png", "enemy_boss_warlord.png",
        extract_calciumtrice_5rows(
            mino_p, 0, 48, 48, 112, 112,
            hue_shift=-26, sat_mult=1.35, val_mult=0.80,
            color_blend=(158, 32, 34, 0.34),
            glow_rgb=(255, 76, 36), glow_strength=0.46,
        ),
        112, 112, CALC_ANIMS, portrait_frame=0, portrait_size=(160, 160),
    )

    # --- VFX 64-frame Explosion Sheet ---
    boom = load_rgba(boom_p).resize((512, 512), Image.Resampling.LANCZOS)
    register(
        "vfx.explosion_sheet", "vfx_explosion_sheet.png", None,
        boom,
        64, 64,
        {
            "explode": {"start": 0, "end": 63, "frameRate": 36, "repeat": 0},
        },
    )

    return spritesheets_meta


# =============================================================================
# 2. REAL KENNEY MEDIEVAL RTS TOWERS (21 keys, 128x128 RGBA)
# =============================================================================

def load_kenney(folder: str, name: str) -> Image.Image:
    return load_rgba(KENNEY_RETINA / folder / f"medieval{name}.png")


def draw_glow_hi(img: Image.Image, cx: float, cy: float, r: float, rgb: Tuple[int, int, int], strength: float = 0.78):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for mult, am in [(1.0, 0.26), (0.62, 0.48), (0.32, 0.80)]:
        rr = r * mult
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=(rgb[0], rgb[1], rgb[2], clamp(255 * strength * am)))
    layer = layer.filter(ImageFilter.GaussianBlur(radius=max(3, r * 0.25)))
    img.alpha_composite(layer)


def draw_tower_pad_kenney(canvas: Image.Image, tint: Optional[Tuple[int, int, int, float]] = None):
    """Creates a crisp beveled medieval stone foundation pad textured from Kenney Tile_15."""
    W = canvas.width
    tile = load_kenney("Tile", "Tile_15").resize((W, W), Image.Resampling.LANCZOS)
    if tint:
        tile = tint_rgba(tile, color_blend=tint)

    cx, cy, rx, ry = W * 0.5, W * 0.76, W * 0.36, W * 0.165
    # Ground shadow
    sh = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse((cx - rx * 1.08, cy - ry * 0.9, cx + rx * 1.08, cy + ry * 1.25), fill=(14, 12, 22, 95))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=8))
    canvas.alpha_composite(sh)

    # Dark lower bevel
    d = ImageDraw.Draw(canvas)
    d.ellipse((cx - rx, cy - ry + 10, cx + rx, cy + ry + 10), fill=(76, 78, 86, 255), outline=INK, width=5)

    # Clipped stone texture top face
    mask = Image.new("L", (W, W), 0)
    ImageDraw.Draw(mask).ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=255)
    top_pad = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    top_pad.paste(tile, (0, 0), mask)
    canvas.alpha_composite(top_pad)

    d = ImageDraw.Draw(canvas)
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), outline=INK, width=5)
    d.ellipse((cx - rx * 0.78, cy - ry * 0.74, cx + rx * 0.78, cy + ry * 0.74), outline=(92, 96, 106, 190), width=3)


def place_prop(canvas: Image.Image, prop: Image.Image, cx: float, bottom_y: float, max_w: float, max_h: float):
    bbox = prop.getbbox()
    if bbox:
        prop = prop.crop(bbox)
    scale = min(max_w / max(1, prop.width), max_h / max(1, prop.height))
    nw, nh = max(1, int(round(prop.width * scale))), max(1, int(round(prop.height * scale)))
    resized = prop.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.alpha_composite(resized, (int(round(cx - nw / 2.0)), int(round(bottom_y - nh))))


def draw_flag_hi(d: ImageDraw.ImageDraw, x: float, y_top: float, pole_h: float, color: Tuple[int, int, int], dir_x: int = 1):
    d.line([(x, y_top), (x, y_top + pole_h)], fill=(66, 48, 36, 255), width=5)
    pts = [
        (x + 2 * dir_x, y_top + 2),
        (x + 42 * dir_x, y_top + 12),
        (x + 30 * dir_x, y_top + 20),
        (x + 40 * dir_x, y_top + 28),
        (x + 2 * dir_x, y_top + 32),
    ]
    d.polygon(pts, fill=color + (255,), outline=INK)
    d.line(pts + [pts[0]], fill=INK, width=3)


def finalize_tower(hi: Image.Image) -> Image.Image:
    """Adds subtle crisp silhouette outline + LANCZOS downscale 384 -> 128."""
    arr = np.array(hi)
    alpha = arr[:, :, 3]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    dil = cv2.dilate(alpha, k, iterations=1)
    stroke = np.zeros_like(arr)
    stroke[:, :, :3] = INK[:3]
    stroke[:, :, 3] = np.clip(dil.astype(np.float32) * 0.92, 0, 255).astype(np.uint8)
    comp = Image.alpha_composite(Image.fromarray(stroke, "RGBA"), hi)
    return comp.resize((128, 128), Image.Resampling.LANCZOS)


def build_all_kenney_towers():
    towers_dir = ASSETS_DIR / "towers"
    towers_dir.mkdir(parents=True, exist_ok=True)
    W = 384

    def new_c() -> Image.Image:
        return Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # --- tower.slot ---
    c = new_c()
    draw_tower_pad_kenney(c)
    d = ImageDraw.Draw(c)
    # Subtle warm build compass ring on stone pad
    d.ellipse((152, 268, 232, 314), outline=(232, 194, 88, 210), width=5)
    d.line([(192, 260), (192, 322)], fill=(232, 194, 88, 210), width=5)
    d.line([(144, 291), (240, 291)], fill=(232, 194, 88, 210), width=5)
    # Tiny Kenney bushes around pad edge
    bush = load_kenney("Environment", "Environment_12")
    place_prop(c, bush, 74, 314, 40, 40)
    place_prop(c, bush, 310, 312, 38, 38)
    finalize_tower(c).save(towers_dir / "slot.png", format="PNG", optimize=True)

    # --- ARCHER LINE ---
    # archer_1: Kenney wooden lookout outpost (Structure_22) with selective crimson awning + flag
    c = new_c()
    draw_tower_pad_kenney(c)
    s22 = recolor_hue_range(load_kenney("Structure", "Structure_22"), 90, 175, target_h_deg=4, sat_mult=1.18, val_mult=1.0)
    place_prop(c, s22, 192, 314, 186, 200)
    d = ImageDraw.Draw(c)
    draw_flag_hi(d, 192, 68, 66, (206, 56, 48))
    finalize_tower(c).save(towers_dir / "archer_1.png", format="PNG", optimize=True)

    # archer_2: Kenney fortified watchtower (Structure_19) + bow banner
    c = new_c()
    draw_tower_pad_kenney(c)
    place_prop(c, load_kenney("Structure", "Structure_19"), 192, 316, 206, 232)
    d = ImageDraw.Draw(c)
    draw_flag_hi(d, 192, 40, 56, (214, 54, 46))
    finalize_tower(c).save(towers_dir / "archer_2.png", format="PNG", optimize=True)

    # archer_3: Kenney stone bastion keep (Structure_05) + pitched terracotta spire (Structure_01)
    c = new_c()
    draw_tower_pad_kenney(c)
    place_prop(c, load_kenney("Structure", "Structure_05"), 192, 322, 224, 188)
    place_prop(c, load_kenney("Structure", "Structure_01"), 192, 206, 174, 148)
    d = ImageDraw.Draw(c)
    draw_flag_hi(d, 192, 24, 48, (224, 52, 44))
    finalize_tower(c).save(towers_dir / "archer_3.png", format="PNG", optimize=True)

    # archer_4a (Marksman): Kenney twin-tower fortress (Structure_02) + golden sniper crest & twin flags
    c = new_c()
    draw_tower_pad_kenney(c, (224, 196, 152, 0.14))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_02"), sat_mult=1.22, val_mult=1.04), 192, 324, 266, 214)
    d = ImageDraw.Draw(c)
    # Mounted golden sniper crossbow turret
    d.line([(134, 158), (250, 158)], fill=(246, 204, 82, 255), width=12)
    d.line([(134, 158), (250, 158)], fill=INK, width=3)
    d.line([(192, 108), (192, 194)], fill=(238, 188, 68, 255), width=12)
    draw_glow_hi(c, 192, 112, 34, (255, 208, 76), 0.78)
    d = ImageDraw.Draw(c)
    d.ellipse((178, 98, 206, 126), fill=(255, 232, 118, 255), outline=INK, width=4)
    draw_flag_hi(d, 102, 74, 72, (224, 48, 44))
    draw_flag_hi(d, 282, 74, 72, (224, 48, 44), dir_x=-1)
    finalize_tower(c).save(towers_dir / "archer_4a.png", format="PNG", optimize=True)

    # archer_4b (Venom Ranger): Kenney elven lodge (Structure_23) framed by real Kenney pines + glowing toxin orb
    c = new_c()
    draw_tower_pad_kenney(c, (88, 148, 82, 0.22))
    pine = load_kenney("Environment", "Environment_03")
    place_prop(c, pine, 108, 286, 112, 180)
    place_prop(c, pine, 276, 286, 112, 180)
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_23"), sat_mult=1.25), 192, 324, 214, 218)
    draw_glow_hi(c, 192, 236, 48, (88, 255, 82), 0.85)
    d = ImageDraw.Draw(c)
    d.ellipse((168, 212, 216, 260), fill=(86, 242, 78, 255), outline=INK, width=5)
    d.ellipse((178, 222, 194, 238), fill=(214, 255, 178, 255))
    draw_flag_hi(d, 192, 42, 68, (54, 188, 74))
    finalize_tower(c).save(towers_dir / "archer_4b.png", format="PNG", optimize=True)

    # --- BARRACKS LINE ---
    # barracks_1: Kenney cottage hall (Structure_17) with selective royal-blue roof (warm beige walls preserved!)
    c = new_c()
    draw_tower_pad_kenney(c)
    s17 = recolor_hue_range(load_kenney("Structure", "Structure_17"), 90, 175, target_h_deg=216, sat_mult=1.15, val_mult=1.05)
    place_prop(c, s17, 192, 318, 206, 226)
    d = ImageDraw.Draw(c)
    draw_flag_hi(d, 192, 48, 56, (48, 118, 212))
    finalize_tower(c).save(towers_dir / "barracks_1.png", format="PNG", optimize=True)

    # barracks_2: Kenney timber-and-stone guardhouse (Structure_09) with selective royal-blue roof
    c = new_c()
    draw_tower_pad_kenney(c)
    s09 = recolor_hue_range(load_kenney("Structure", "Structure_09"), 90, 175, target_h_deg=216, sat_mult=1.15, val_mult=1.05)
    place_prop(c, s09, 192, 320, 226, 226)
    d = ImageDraw.Draw(c)
    draw_flag_hi(d, 192, 40, 58, (44, 116, 214))
    finalize_tower(c).save(towers_dir / "barracks_2.png", format="PNG", optimize=True)

    # barracks_3: Kenney grand castle gatehouse (Structure_06) with selective royal-blue roofs & warm wood gate
    c = new_c()
    draw_tower_pad_kenney(c)
    s06 = recolor_hue_range(load_kenney("Structure", "Structure_06"), 350, 26, target_h_deg=216, sat_min=55, sat_mult=1.15, val_mult=1.0)
    place_prop(c, s06, 192, 322, 268, 220)
    d = ImageDraw.Draw(c)
    draw_flag_hi(d, 102, 56, 72, (46, 122, 218))
    draw_flag_hi(d, 282, 56, 72, (46, 122, 218), dir_x=-1)
    finalize_tower(c).save(towers_dir / "barracks_3.png", format="PNG", optimize=True)

    # barracks_4a (Paladin Keep): Kenney cathedral (Structure_04) with pure white marble & radiant golden roof
    c = new_c()
    draw_tower_pad_kenney(c, (242, 218, 146, 0.22))
    s04 = recolor_hue_range(load_kenney("Structure", "Structure_04"), 90, 175, target_h_deg=44, sat_mult=1.10, val_mult=1.30)
    place_prop(c, tint_rgba(s04, val_mult=1.06), 192, 324, 248, 226)
    draw_glow_hi(c, 192, 102, 62, (255, 224, 112), 0.85)
    d = ImageDraw.Draw(c)
    d.rectangle((184, 34, 200, 126), fill=(248, 208, 76, 255), outline=INK, width=4)
    d.rectangle((162, 54, 222, 70), fill=(248, 208, 76, 255), outline=INK, width=4)
    finalize_tower(c).save(towers_dir / "barracks_4a.png", format="PNG", optimize=True)

    # barracks_4b (Shadow Guild): Kenney lodge (Structure_21) selective dark crimson-purple roof & charcoal walls
    c = new_c()
    draw_tower_pad_kenney(c, (72, 56, 98, 0.34))
    s21 = recolor_hue_range(load_kenney("Structure", "Structure_21"), 90, 175, target_h_deg=278, sat_mult=1.15, val_mult=0.72)
    s21 = tint_rgba(s21, sat_mult=0.75, val_mult=0.68, color_blend=(56, 42, 82, 0.28))
    place_prop(c, s21, 192, 324, 252, 232)
    for lx in (134, 250):
        draw_glow_hi(c, lx, 246, 30, (206, 76, 255), 0.86)
        ImageDraw.Draw(c).ellipse((lx - 9, 237, lx + 9, 255), fill=(234, 152, 255, 255), outline=INK, width=3)
    d = ImageDraw.Draw(c)
    d.line([(162, 102), (222, 154)], fill=(224, 232, 246, 255), width=8)
    d.line([(222, 102), (162, 154)], fill=(224, 232, 246, 255), width=8)
    finalize_tower(c).save(towers_dir / "barracks_4b.png", format="PNG", optimize=True)

    # --- MAGE LINE ---
    # mage_1: Kenney carved stone spire (Structure_12) + glowing azure orb
    c = new_c()
    draw_tower_pad_kenney(c, (112, 134, 186, 0.16))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_12"), color_blend=(142, 152, 198, 0.22)), 192, 322, 162, 212)
    draw_glow_hi(c, 192, 104, 62, (72, 206, 255), 0.90)
    d = ImageDraw.Draw(c)
    d.ellipse((158, 70, 226, 138), fill=(84, 212, 255, 255), outline=INK, width=5)
    d.ellipse((170, 82, 192, 102), fill=(226, 250, 255, 255))
    finalize_tower(c).save(towers_dir / "mage_1.png", format="PNG", optimize=True)

    # mage_2: Kenney stone tower (Structure_05) violet-tinted + floating arcane crystal & ring
    c = new_c()
    draw_tower_pad_kenney(c, (124, 102, 176, 0.20))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_05"), hue_shift_deg=245, sat_mult=1.25, color_blend=(132, 106, 188, 0.28)), 192, 322, 214, 188)
    draw_glow_hi(c, 192, 102, 72, (156, 118, 255), 0.92)
    d = ImageDraw.Draw(c)
    d.ellipse((124, 86, 260, 124), outline=(176, 236, 255, 235), width=6)
    crys = [(192, 48), (224, 102), (192, 152), (160, 102)]
    d.polygon(crys, fill=(138, 196, 255, 255), outline=INK)
    d.polygon([(192, 48), (192, 152), (160, 102)], fill=(204, 240, 255, 255))
    d.line(crys + [crys[0]], fill=INK, width=4)
    finalize_tower(c).save(towers_dir / "mage_2.png", format="PNG", optimize=True)

    # mage_3: Kenney spire + violet keep with gilded prongs & radiant amethyst crystal
    c = new_c()
    draw_tower_pad_kenney(c, (132, 92, 186, 0.24))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_01"), hue_shift_deg=256, sat_mult=1.35, color_blend=(116, 76, 178, 0.32)), 192, 322, 214, 206)
    draw_glow_hi(c, 192, 96, 80, (206, 86, 255), 0.94)
    d = ImageDraw.Draw(c)
    for px in (144, 240):
        d.polygon([(px - 10, 152), (px, 98), (px + 10, 152)], fill=(242, 198, 76, 255), outline=INK)
    crys = [(192, 36), (228, 96), (192, 154), (156, 96)]
    d.polygon(crys, fill=(198, 92, 255, 255), outline=INK)
    d.polygon([(192, 36), (192, 154), (156, 96)], fill=(238, 176, 255, 255))
    d.line(crys + [crys[0]], fill=INK, width=5)
    finalize_tower(c).save(towers_dir / "mage_3.png", format="PNG", optimize=True)

    # mage_4a (Arcane Spire): Kenney twin-tower arcane citadel + cosmic 8-point radiant star & dual rings
    c = new_c()
    draw_tower_pad_kenney(c, (118, 76, 182, 0.30))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_02"), hue_shift_deg=258, sat_mult=1.35, val_mult=0.92, color_blend=(102, 58, 168, 0.34)), 192, 324, 256, 204)
    draw_glow_hi(c, 192, 96, 88, (238, 86, 255), 0.96)
    d = ImageDraw.Draw(c)
    d.ellipse((116, 70, 268, 122), outline=(112, 238, 255, 240), width=6)
    d.ellipse((142, 46, 242, 146), outline=(255, 204, 88, 235), width=5)
    pts = []
    for i in range(16):
        ang = i * math.pi / 8.0 - math.pi / 2.0
        rad = 52 if i % 2 == 0 else 22
        pts.append((192 + math.cos(ang) * rad, 96 + math.sin(ang) * rad))
    d.polygon(pts, fill=(255, 232, 255, 255), outline=INK)
    finalize_tower(c).save(towers_dir / "mage_4a.png", format="PNG", optimize=True)

    # mage_4b (Frost Sanctum): Kenney stone citadel shifted glacial ice-blue + jagged ice shards
    c = new_c()
    draw_tower_pad_kenney(c, (124, 196, 238, 0.32))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_05"), hue_shift_deg=194, sat_mult=1.30, val_mult=1.12, color_blend=(126, 212, 255, 0.38)), 192, 324, 224, 192)
    draw_glow_hi(c, 192, 126, 82, (128, 232, 255), 0.90)
    d = ImageDraw.Draw(c)
    for sh, col in [
        ([(106, 218), (132, 108), (164, 198)], (118, 204, 248, 255)),
        ([(278, 218), (252, 108), (220, 198)], (104, 188, 238, 255)),
        ([(146, 194), (192, 42), (238, 194)], (176, 234, 255, 255)),
    ]:
        d.polygon(sh, fill=col, outline=INK)
        d.line(sh + [sh[0]], fill=INK, width=4)
    d.polygon([(152, 190), (192, 50), (192, 190)], fill=(228, 250, 255, 235))
    finalize_tower(c).save(towers_dir / "mage_4b.png", format="PNG", optimize=True)

    # --- ARTILLERY LINE ---
    # artillery_1: Kenney timber-and-stone bastion (Structure_08) + iron cannon barrel
    c = new_c()
    draw_tower_pad_kenney(c)
    place_prop(c, load_kenney("Structure", "Structure_08"), 192, 320, 204, 188)
    d = ImageDraw.Draw(c)
    barrel = [(142, 194), (242, 124), (268, 162), (166, 226)]
    d.polygon(barrel, fill=(70, 76, 88, 255), outline=INK)
    d.line(barrel + [barrel[0]], fill=INK, width=5)
    d.ellipse((234, 122, 274, 164), fill=(36, 38, 46, 255), outline=INK, width=4)
    d.line([(182, 166), (206, 204)], fill=(224, 176, 72, 255), width=10)
    finalize_tower(c).save(towers_dir / "artillery_1.png", format="PNG", optimize=True)

    # artillery_2: Kenney heavy stone bunker (Structure_05) + upturned brass-banded bombard mortar
    c = new_c()
    draw_tower_pad_kenney(c)
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_05"), sat_mult=0.6, val_mult=0.90), 192, 322, 226, 178)
    d = ImageDraw.Draw(c)
    d.polygon([(148, 194), (160, 102), (224, 102), (236, 194)], fill=(78, 82, 96, 255), outline=INK)
    d.line([(148, 194), (160, 102), (224, 102), (236, 194)], fill=INK, width=5)
    d.rectangle((154, 138, 230, 154), fill=(232, 184, 72, 255), outline=INK, width=4)
    d.ellipse((158, 90, 226, 118), fill=(34, 34, 42, 255), outline=(232, 184, 72, 255), width=5)
    finalize_tower(c).save(towers_dir / "artillery_2.png", format="PNG", optimize=True)

    # artillery_3: Kenney stone forge (Structure_20) + Kenney flame + twin siege barrels
    c = new_c()
    draw_tower_pad_kenney(c, (116, 112, 122, 0.20))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_20"), sat_mult=0.55, val_mult=0.88), 192, 324, 242, 214)
    d = ImageDraw.Draw(c)
    for dx in (-32, 32):
        cx = 192 + dx
        d.polygon([(cx - 22, 182), (cx - 17, 88), (cx + 17, 88), (cx + 22, 182)], fill=(68, 74, 88, 255), outline=INK)
        d.line([(cx - 22, 182), (cx - 17, 88), (cx + 17, 88), (cx + 22, 182)], fill=INK, width=4)
        d.rectangle((cx - 20, 126, cx + 20, 140), fill=(234, 186, 74, 255), outline=INK, width=3)
    place_prop(c, load_kenney("Environment", "Environment_20"), 250, 294, 52, 64)
    finalize_tower(c).save(towers_dir / "artillery_3.png", format="PNG", optimize=True)

    # artillery_4a (Hellfire Mortar): Kenney obsidian volcanic forge + blazing Kenney flame mouth
    c = new_c()
    draw_tower_pad_kenney(c, (92, 54, 48, 0.42))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_20"), sat_mult=0.45, val_mult=0.58, color_blend=(84, 52, 52, 0.42)), 192, 324, 252, 216)
    draw_glow_hi(c, 192, 108, 76, (255, 102, 24), 0.95)
    d = ImageDraw.Draw(c)
    d.polygon([(134, 206), (148, 108), (236, 108), (250, 206)], fill=(78, 56, 56, 255), outline=INK)
    d.line([(134, 206), (148, 108), (236, 108), (250, 206)], fill=INK, width=5)
    d.rectangle((140, 148, 244, 168), fill=(224, 148, 52, 255), outline=INK, width=4)
    place_prop(c, load_kenney("Environment", "Environment_20"), 192, 136, 92, 104)
    finalize_tower(c).save(towers_dir / "artillery_4a.png", format="PNG", optimize=True)

    # artillery_4b (Tesla Coil): Kenney steel bastion + copper coils + crackling electric orb
    c = new_c()
    draw_tower_pad_kenney(c, (98, 126, 164, 0.22))
    place_prop(c, tint_rgba(load_kenney("Structure", "Structure_08"), sat_mult=0.45, val_mult=0.82, color_blend=(88, 106, 138, 0.30)), 192, 324, 224, 178)
    d = ImageDraw.Draw(c)
    d.rectangle((178, 92, 206, 228), fill=(188, 124, 68, 255), outline=INK, width=4)
    for cy, rx in [(208, 58), (180, 48), (154, 38), (130, 30)]:
        d.ellipse((192 - rx, cy - 12, 192 + rx, cy + 12), fill=(214, 166, 84, 255), outline=INK, width=4)
    draw_glow_hi(c, 192, 82, 78, (88, 228, 255), 0.96)
    d = ImageDraw.Draw(c)
    d.ellipse((160, 50, 224, 114), fill=(128, 236, 255, 255), outline=INK, width=5)
    d.ellipse((174, 62, 198, 84), fill=(242, 254, 255, 255))
    d.line([(114, 148), (146, 108), (154, 120), (168, 88)], fill=(218, 252, 255, 255), width=5)
    d.line([(270, 148), (238, 108), (230, 120), (216, 88)], fill=(218, 252, 255, 255), width=5)
    finalize_tower(c).save(towers_dir / "artillery_4b.png", format="PNG", optimize=True)


# =============================================================================
# 3. ENHANCED BIOME MAPS WITH REAL KENNEY PROPS & CASTLES (6 maps, 1280x720)
# =============================================================================

def parse_shared_map_layout(map_id: str) -> Optional[dict]:
    maps_dir = ROOT_DIR / "packages" / "shared" / "src" / "data" / "maps"
    if not maps_dir.exists():
        return None
    for ts_file in maps_dir.glob("*.ts"):
        text = ts_file.read_text(encoding="utf-8", errors="ignore")
        id_pat = re.search(rf"id\s*:\s*['\"]{re.escape(map_id)}['\"]", text)
        if not id_pat:
            continue
        sub = text[id_pat.start():]
        next_map = re.search(r"id\s*:\s*['\"](map_\d+|endless)['\"]", sub[20:])
        if next_map:
            sub = sub[: 20 + next_map.start()]
        paths: List[List[Tuple[float, float]]] = []
        for wp_m in re.finditer(r"waypoints\s*:\s*\[(.*?)\]", sub, flags=re.S):
            pts = [(float(x), float(y)) for x, y in re.findall(r"\{\s*x\s*:\s*([\d.]+)\s*,\s*y\s*:\s*([\d.]+)\s*\}", wp_m.group(1))]
            if len(pts) >= 2:
                paths.append(pts)
        slots: List[Tuple[float, float]] = []
        bs_m = re.search(r"buildSlots\s*:\s*\[(.*?)\]", sub, flags=re.S)
        if bs_m:
            slots = [(float(x), float(y)) for x, y in re.findall(r"x\s*:\s*([\d.]+)\s*,\s*y\s*:\s*([\d.]+)", bs_m.group(1))]
        if paths:
            return {"paths": paths, "slots": slots}
    return None


def fbm_noise(h: int, w: int, seed: int = 42, octaves: Tuple[int, ...] = (28, 72, 150, 280)) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    ws, wt = 0.0, 1.0
    for sc in octaves:
        gh, gw = max(2, h // sc + 2), max(2, w // sc + 2)
        up = cv2.resize(rng.random((gh, gw), dtype=np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
        acc += up * wt
        ws += wt
        wt *= 0.52
    acc /= max(ws, 1e-6)
    return (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)


def point_to_segments_dist(px: float, py: float, paths: List[List[Tuple[float, float]]]) -> float:
    best = 1e9
    for path in paths:
        for i in range(len(path) - 1):
            x1, y1 = path[i]
            x2, y2 = path[i + 1]
            dx, dy = x2 - x1, y2 - y1
            l2 = dx * dx + dy * dy
            t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
            d = math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
            if d < best:
                best = d
    return best


def draw_rotated_bridge(img: Image.Image, cx: float, cy: float, ang_rad: float, length: float = 98, width: float = 64):
    bw, bh = int(length + 32), int(width + 32)
    patch = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    pd = ImageDraw.Draw(patch)
    x0, y0, x1, y1 = 16, 16, bw - 16, bh - 16
    pd.rectangle((x0 + 4, y0 + 6, x1 + 4, y1 + 8), fill=(18, 24, 22, 110))
    n = max(6, int(length / 13))
    pw = length / n
    for i in range(n):
        px0 = x0 + i * pw
        tone = 0.92 + 0.14 * ((i % 3) - 1)
        pd.rectangle((px0, y0, px0 + pw - 2, y1), fill=(clamp(136 * tone), clamp(92 * tone), clamp(54 * tone), 255), outline=INK, width=2)
    for ry in (y0 + 2, y1 - 8):
        pd.rectangle((x0 - 4, ry, x1 + 4, ry + 6), fill=(96, 64, 38, 255), outline=INK, width=2)
        for px in (x0, (x0 + x1) * 0.5, x1):
            pd.ellipse((px - 6, ry - 3, px + 6, ry + 9), fill=(162, 112, 64, 255), outline=INK, width=2)
    rot = patch.rotate(-math.degrees(ang_rad), resample=Image.Resampling.BICUBIC, expand=True)
    img.alpha_composite(rot, (int(round(cx - rot.width / 2.0)), int(round(cy - rot.height / 2.0))))


def build_all_kenney_maps():
    maps_dir = ASSETS_DIR / "maps"
    maps_dir.mkdir(parents=True, exist_ok=True)
    W, H = 1280, 720

    # Preload crisp Kenney props
    k_trees_raw = [load_kenney("Environment", f"Environment_0{i}") for i in (1, 2, 3)] + [load_kenney("Environment", "Environment_21")]
    k_rocks_grey = [load_kenney("Environment", f"Environment_0{i}") for i in (6, 7, 8, 9)]
    k_rocks_brown = [load_kenney("Environment", f"Environment_{i}") for i in (14, 15, 16)]
    k_bushes = [load_kenney("Environment", "Environment_12"), load_kenney("Environment", "Environment_19")]
    k_log = load_kenney("Environment", "Environment_05")
    k_flame = load_kenney("Environment", "Environment_20")
    k_castle_gate = load_kenney("Structure", "Structure_06")
    k_cottages = [load_kenney("Structure", "Structure_17"), load_kenney("Structure", "Structure_18")]

    biomes = {
        "map_01": {
            "seed": 101, "accent": "meadow",
            "ga": (96, 152, 68), "gb": (132, 182, 84), "gc": (74, 124, 52),
            "ro": (146, 114, 74), "ri": (198, 166, 114),
            "tree_tint": (0, 1.08, 1.0, None),
            "rock_set": "grey", "rock_tint": (0, 1.0, 0.98, None),
        },
        "map_02": {
            "seed": 202, "accent": "marsh",
            "ga": (66, 100, 74), "gb": (90, 122, 82), "gc": (46, 74, 62),
            "ro": (98, 86, 64), "ri": (144, 128, 96),
            "tree_tint": (18, 0.78, 0.80, (54, 92, 74, 0.25)),
            "rock_set": "grey", "rock_tint": (12, 0.85, 0.78, (64, 96, 82, 0.25)),
        },
        "map_03": {
            "seed": 303, "accent": "snow",
            "ga": (198, 220, 234), "gb": (232, 242, 250), "gc": (154, 186, 210),
            "ro": (126, 138, 150), "ri": (176, 184, 192),
            "tree_tint": (36, 0.65, 1.05, (206, 236, 252, 0.42)),
            "rock_set": "grey", "rock_tint": (14, 0.85, 1.06, (176, 206, 234, 0.30)),
        },
        "map_04": {
            "seed": 404, "accent": "volcano",
            "ga": (68, 56, 58), "gb": (92, 74, 72), "gc": (46, 38, 42),
            "ro": (106, 82, 68), "ri": (142, 112, 92),
            "tree_tint": (-80, 0.7, 0.55, (92, 46, 38, 0.45)),
            "rock_set": "brown", "rock_tint": (-18, 0.55, 0.54, (64, 52, 56, 0.45)),
        },
        "map_05": {
            "seed": 505, "accent": "bastion",
            "ga": (58, 56, 70), "gb": (78, 76, 92), "gc": (40, 38, 52),
            "ro": (92, 88, 104), "ri": (126, 122, 138),
            "tree_tint": (120, 0.55, 0.55, (56, 48, 82, 0.45)),
            "rock_set": "grey", "rock_tint": (0, 0.65, 0.60, (66, 62, 84, 0.38)),
        },
        "endless": {
            "seed": 606, "accent": "citadel",
            "ga": (88, 128, 76), "gb": (124, 158, 90), "gc": (66, 98, 64),
            "ro": (132, 122, 102), "ri": (184, 170, 140),
            "tree_tint": (6, 1.02, 0.96, None),
            "rock_set": "grey", "rock_tint": (0, 0.95, 0.95, None),
        },
    }

    for mid, cfg in biomes.items():
        layout = parse_shared_map_layout(mid)
        assert layout is not None, f"Missing canonical shared map layout for {mid}"
        paths = layout["paths"]
        slots = layout["slots"]
        accent = cfg["accent"]

        n1 = fbm_noise(H, W, seed=cfg["seed"])
        n2 = fbm_noise(H, W, seed=cfg["seed"] + 19, octaves=(12, 34, 82))
        ga, gb, gc = [np.array(cfg[k], dtype=np.float32) for k in ("ga", "gb", "gc")]
        base = ga * (1 - n1[:, :, None]) + gb * n1[:, :, None]
        patch_amp = 0.22 if accent == "snow" else 0.50
        dark_mask = np.clip((0.46 - n2) * 1.9, 0.0, patch_amp)[:, :, None]
        base = base * (1 - dark_mask) + gc * dark_mask

        if accent == "marsh":
            wm = np.clip((0.33 - n1) * 9.0, 0.0, 1.0)
            fm = np.clip((0.37 - n1) * 9.0, 0.0, 1.0) - wm
            base = base * (1 - wm[:, :, None]) + np.array([38, 84, 88]) * wm[:, :, None]
            base = base * (1 - fm[:, :, None] * 0.42) + np.array([112, 156, 138]) * (fm[:, :, None] * 0.42)
        elif accent == "volcano":
            yy, xx = np.mgrid[0:H, 0:W]
            wt = 54.0 + 30.0 * np.sin(xx / 135.0) + 28.0 * (n1 - 0.5)
            wb = H - 54.0 - 30.0 * np.cos(xx / 145.0) + 28.0 * (n1 - 0.5)
            lm = np.maximum(np.clip((wt - yy) / 26.0, 0.0, 1.0), np.clip((yy - wb) / 26.0, 0.0, 1.0))
            hc = np.clip((lm - 0.35) * 1.7 + (n1 - 0.5) * 0.45, 0.0, 1.0) * (lm > 0.2)
            gr = np.clip((lm + 0.35) * 1.2, 0.0, 1.0) * (1.0 - lm)
            base = base + np.array([96, 28, 10]) * gr[:, :, None]
            base = base * (1 - lm[:, :, None]) + np.array([228, 72, 20]) * lm[:, :, None]
            base = base * (1 - hc[:, :, None] * 0.82) + np.array([255, 208, 68]) * (hc[:, :, None] * 0.82)
        elif accent == "bastion":
            gx = ((np.arange(W) % 64) < 2).astype(np.float32)[None, :]
            gy = ((np.arange(H) % 64) < 2).astype(np.float32)[:, None]
            base = base * (1.0 - np.maximum(gx, gy)[:, :, None] * 0.24)

        yy, xx = np.mgrid[0:H, 0:W]
        vx, vy = (xx - W * 0.5) / (W * 0.55), (yy - H * 0.5) / (H * 0.58)
        vig = np.clip(1.0 - 0.20 * (vx * vx + vy * vy), 0.74, 1.0)
        img = Image.fromarray(np.clip(base * vig[:, :, None], 0, 255).astype(np.uint8), "RGB").convert("RGBA")

        # Smooth road corridors
        road_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        rd = ImageDraw.Draw(road_layer)
        for rw, col in [
            (68, cfg["ro"] + (235,)),
            (52, cfg["ri"] + (242,)),
            (26, tuple(clamp(c * 1.10) for c in cfg["ri"]) + (165,)),
        ]:
            for path in paths:
                for i in range(len(path) - 1):
                    rd.line([path[i], path[i + 1]], fill=col, width=rw)
                for px, py in path:
                    rd.ellipse((px - rw / 2, py - rw / 2, px + rw / 2, py + rw / 2), fill=col)
        r_arr = np.array(road_layer, dtype=np.float32)
        r_arr[:, :, :3] = np.clip(r_arr[:, :, :3] + (n2 - 0.5)[:, :, None] * 30.0, 0, 255)
        img.alpha_composite(Image.fromarray(r_arr.astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(0.8)))

        # Biome-tinted Kenney props
        tt = cfg["tree_tint"]
        rt = cfg["rock_tint"]
        trees = [tint_rgba(t, tt[0], tt[1], tt[2], tt[3]) for t in k_trees_raw]
        rocks = [tint_rgba(r, rt[0], rt[1], rt[2], rt[3]) for r in (k_rocks_grey if cfg["rock_set"] == "grey" else k_rocks_brown)]
        bushes = [tint_rgba(b, tt[0], tt[1], tt[2], tt[3]) for b in k_bushes]

        decor = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        dd = ImageDraw.Draw(decor)
        rng = random.Random(cfg["seed"] * 17)

        # Rotated wooden bridges for Misty Marsh
        if accent == "marsh":
            for path in paths:
                for i in range(len(path) - 1):
                    x1, y1 = path[i]
                    x2, y2 = path[i + 1]
                    mx, my = (x1 + x2) * 0.5, (y1 + y2) * 0.5
                    ang = math.atan2(y2 - y1, x2 - x1)
                    if math.hypot(x2 - x1, y2 - y1) > 140 and 220 < mx < 980:
                        perp = ang + math.pi / 2.0
                        c_pts = [(mx + math.cos(perp) * 86, my + math.sin(perp) * 86), (mx - math.cos(perp) * 86, my - math.sin(perp) * 86)]
                        dd.line(c_pts, fill=(38, 86, 92, 210), width=62)
                        dd.line(c_pts, fill=(68, 122, 124, 150), width=34)
                        draw_rotated_bridge(decor, mx, my, ang)
                        break

        # Scenic Kenney village cottages in calm corners for meadow & citadel
        placed: List[Tuple[float, float, float]] = []
        if accent in ("meadow", "citadel"):
            for cx, cy in [(106, 126), (1140, 124), (112, 620)]:
                if point_to_segments_dist(cx, cy, paths) > 95 and all(math.hypot(cx - sx, cy - sy) > 95 for sx, sy in slots):
                    house = rng.choice(k_cottages)
                    place_prop(decor, house, cx, cy, 82, 82)
                    placed.append((cx, cy, 52))

        # Scatter real Kenney trees, bushes, boulders & logs keeping paths & build slots 100% clear
        cands = sorted([(rng.uniform(28, W - 28), rng.uniform(34, H - 22)) for _ in range(360)], key=lambda p: p[1])
        for px, py in cands:
            if point_to_segments_dist(px, py, paths) < 76:
                continue
            if any(math.hypot(px - sx, py - sy) < 68 for sx, sy in slots):
                continue
            if any(math.hypot(px - ox, py - oy) < (orad + 22) for ox, oy, orad in placed):
                continue
            if accent == "volcano" and (py < 74 or py > H - 74):
                continue
            near_edge = px < 175 or px > W - 175 or py < 120 or py > H - 125
            if not near_edge and rng.random() > 0.30:
                continue

            if accent in ("meadow", "marsh", "snow", "citadel") and rng.random() < 0.72:
                sp = rng.choice(trees if rng.random() < 0.80 else bushes)
                sz = rng.uniform(54, 78) if sp in trees else rng.uniform(30, 44)
                place_prop(decor, sp, px, py, sz, sz * 1.25)
                placed.append((px, py, sz * 0.42))
            else:
                sp = k_log if (accent in ("meadow", "marsh") and rng.random() < 0.14) else rng.choice(rocks)
                sz = rng.uniform(38, 56)
                place_prop(decor, sp, px, py, sz, sz)
                placed.append((px, py, sz * 0.44))

        # Real Kenney Stone Castle Gatehouse at defended kingdom exit!
        exit_y = paths[0][-1][1]
        gy = max(125, min(H - 125, exit_y))
        gate = recolor_hue_range(k_castle_gate, 350, 26, target_h_deg=216, sat_min=55, sat_mult=1.15, val_mult=1.0)
        place_prop(decor, gate, W - 46, gy + 44, 118, 128)

        img.alpha_composite(decor)

        # Atmospheric overlays & Kenney fire braziers
        if accent == "marsh":
            mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            md = ImageDraw.Draw(mist)
            for mx, my, mr in [(220, 140, 180), (980, 560, 210), (620, 120, 170)]:
                md.ellipse((mx - mr, my - mr * 0.45, mx + mr, my + mr * 0.45), fill=(196, 224, 208, 36))
            img.alpha_composite(mist.filter(ImageFilter.GaussianBlur(36)))
        elif accent in ("bastion", "citadel", "volcano"):
            brazier_pts = (
                [(180, 96), (640, 88), (1080, 96), (180, 624), (1080, 624)] if accent == "bastion"
                else [(1110, 260), (1110, 460)] if accent == "citadel"
                else [(220, 102), (1060, 102), (220, 618), (1060, 618)]
            )
            for tx, ty in brazier_pts:
                if point_to_segments_dist(tx, ty, paths) < 55:
                    continue
                draw_glow_hi(img, tx, ty - 8, 52, (255, 138, 42), 0.62)
                ImageDraw.Draw(img).ellipse((tx - 15, ty - 6, tx + 15, ty + 10), fill=(58, 54, 68, 255), outline=INK, width=3)
                place_prop(img, k_flame, tx, ty + 4, 26, 34)

        img.convert("RGB").save(maps_dir / f"{mid}.png", format="PNG", optimize=True)


# =============================================================================
# 4. COPY ORCHESTRAL CC0 OGG BGM & UPDATE AUDIO MANIFEST
# =============================================================================

BGM_SOURCES = {
    "bgm.menu": ("bgm_menu.ogg", MUSIC_PACK / "medieval-town" / "The_Old_Tower_Inn_1.mp3.ogg"),
    "bgm.battle": ("bgm_battle.ogg", MUSIC_PACK / "battle-theme-a" / "battleThemeA_0.mp3.ogg"),
    "bgm.boss": ("bgm_boss.ogg", MUSIC_PACK / "boss-battle-music" / "Juhani Junkala - Epic Boss Battle Preview.mp3.ogg"),
    "bgm.victory": ("bgm_victory.ogg", MUSIC_PACK / "victory" / "fanfare1.ogg"),
    "bgm.defeat": ("bgm_defeat.ogg", MUSIC_PACK / "defeat-theme" / "Game Over II ~ v1.mp3.ogg"),
}


def import_orchestral_bgm():
    audio_dir = ASSETS_DIR / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    # Remove superseded synthetic bgm_*.wav so APK stays lean
    for old_bgm in audio_dir.glob("bgm_*.wav"):
        old_bgm.unlink()

    audio_manifest: Dict[str, str] = {}
    for key, (dst_name, src_path) in BGM_SOURCES.items():
        assert src_path.exists(), f"Missing BGM source: {src_path}"
        shutil.copy2(src_path, audio_dir / dst_name)
        audio_manifest[key] = f"/assets/audio/{dst_name}"

    sfx_keys = [
        "sfx.build", "sfx.upgrade", "sfx.sell", "sfx.arrow", "sfx.magic",
        "sfx.cannon", "sfx.lightning", "sfx.sword", "sfx.enemy_die",
        "sfx.wave_start", "sfx.life_lost", "sfx.meteor", "sfx.reinforcements", "sfx.ui_click",
    ]
    for k in sfx_keys:
        fname = k.replace(".", "_") + ".wav"
        assert (audio_dir / fname).exists(), f"Missing SFX file: {audio_dir / fname}"
        audio_manifest[k] = f"/assets/audio/{fname}"

    (ASSETS_DIR / "audio-manifest.json").write_text(
        json.dumps(audio_manifest, indent=2) + "\n", encoding="utf-8"
    )


# =============================================================================
# 5. WRITE MANIFEST.JSON (BACKWARD-COMPATIBLE TOP-LEVEL KEYS + "spritesheets")
#    AND UPDATED ASSETS_CREDITS.MD
# =============================================================================

TOP_LEVEL_IMAGES: Dict[str, str] = {
    "map.map_01": "/assets/maps/map_01.png",
    "map.map_02": "/assets/maps/map_02.png",
    "map.map_03": "/assets/maps/map_03.png",
    "map.map_04": "/assets/maps/map_04.png",
    "map.map_05": "/assets/maps/map_05.png",
    "map.endless": "/assets/maps/endless.png",
    "ui.title_bg": "/assets/ui/title_bg.png",
    "tower.slot": "/assets/towers/slot.png",
    "tower.archer_1": "/assets/towers/archer_1.png",
    "tower.archer_2": "/assets/towers/archer_2.png",
    "tower.archer_3": "/assets/towers/archer_3.png",
    "tower.archer_4a": "/assets/towers/archer_4a.png",
    "tower.archer_4b": "/assets/towers/archer_4b.png",
    "tower.barracks_1": "/assets/towers/barracks_1.png",
    "tower.barracks_2": "/assets/towers/barracks_2.png",
    "tower.barracks_3": "/assets/towers/barracks_3.png",
    "tower.barracks_4a": "/assets/towers/barracks_4a.png",
    "tower.barracks_4b": "/assets/towers/barracks_4b.png",
    "tower.mage_1": "/assets/towers/mage_1.png",
    "tower.mage_2": "/assets/towers/mage_2.png",
    "tower.mage_3": "/assets/towers/mage_3.png",
    "tower.mage_4a": "/assets/towers/mage_4a.png",
    "tower.mage_4b": "/assets/towers/mage_4b.png",
    "tower.artillery_1": "/assets/towers/artillery_1.png",
    "tower.artillery_2": "/assets/towers/artillery_2.png",
    "tower.artillery_3": "/assets/towers/artillery_3.png",
    "tower.artillery_4a": "/assets/towers/artillery_4a.png",
    "tower.artillery_4b": "/assets/towers/artillery_4b.png",
    "enemy.goblin": "/assets/units/enemy_goblin.png",
    "enemy.wolf": "/assets/units/enemy_wolf.png",
    "enemy.orc_knight": "/assets/units/enemy_orc_knight.png",
    "enemy.golem": "/assets/units/enemy_golem.png",
    "enemy.dark_acolyte": "/assets/units/enemy_dark_acolyte.png",
    "enemy.wraith": "/assets/units/enemy_wraith.png",
    "enemy.harpy": "/assets/units/enemy_harpy.png",
    "enemy.wyvern": "/assets/units/enemy_wyvern.png",
    "enemy.shaman": "/assets/units/enemy_shaman.png",
    "enemy.necromancer": "/assets/units/enemy_necromancer.png",
    "enemy.boss_warlord": "/assets/units/enemy_boss_warlord.png",
    "hero.sir_roland": "/assets/units/hero_sir_roland.png",
    "hero.lyra": "/assets/units/hero_lyra.png",
    "ally.soldier": "/assets/units/ally_soldier.png",
    "ally.paladin": "/assets/units/ally_paladin.png",
    "ally.assassin": "/assets/units/ally_assassin.png",
    "ally.militia": "/assets/units/ally_militia.png",
    "proj.arrow": "/assets/projectiles/arrow.png",
    "proj.venom_arrow": "/assets/projectiles/venom_arrow.png",
    "proj.magic_bolt": "/assets/projectiles/magic_bolt.png",
    "proj.frost_bolt": "/assets/projectiles/frost_bolt.png",
    "proj.cannonball": "/assets/projectiles/cannonball.png",
    "proj.lightning": "/assets/projectiles/lightning.png",
    "proj.meteor": "/assets/projectiles/meteor.png",
    "icon.reinforcements": "/assets/icons/reinforcements.png",
    "icon.meteor_strike": "/assets/icons/meteor_strike.png",
    "icon.gold": "/assets/icons/gold.png",
    "icon.heart": "/assets/icons/heart.png",
    "icon.star": "/assets/icons/star.png",
    "icon.shield": "/assets/icons/shield.png",
    "icon.skull": "/assets/icons/skull.png",
}


def write_manifest_and_credits(spritesheets_meta: Dict[str, dict]):
    manifest: dict = dict(TOP_LEVEL_IMAGES)
    manifest["spritesheets"] = spritesheets_meta
    (ASSETS_DIR / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )

    credits = """# Kingdom Bastion TD — Assets Credits & Licenses

All external assets used in **Kingdom Bastion TD** are verified free open-license works (**CC0 1.0 Public Domain** or **CC-BY 3.0**), processed cleanly into `apps/client/public/assets/` by `tools/import-downloaded-assets.py`.

---

## 1. Towers, Structures & Map Environment Props
- **RTS Pack: Medieval (120+ assets)**
  - **Author**: Kenney Vleugels (`Kenney.nl`)
  - **Source**: https://opengameart.org/content/medieval-rts-120
  - **License**: **CC0 1.0 Universal (Public Domain)**
  - **Used for**: All 21 tower sprites (`tower.slot`, `tower.archer_1..4b`, `tower.barracks_1..4b`, `tower.mage_1..4b`, `tower.artillery_1..4b`) and scenic medieval trees, pines, rocks, flames, village cottages, and castle gatehouses across all 6 biome maps (`map.map_01`..`map.endless`).

## 2. Animated Character, Hero, Ally & Enemy Spritesheets
- **Calciumtrice Animated Fantasy Spritesheets**
  - **Author**: Calciumtrice (OpenGameArt)
  - **License**: **CC-BY 3.0** (https://creativecommons.org/licenses/by/3.0/)
  - **Sources & Usage**:
    - *Animated Warrior* — https://opengameart.org/content/animated-warrior (`hero.sir_roland`, `ally.soldier`)
    - *Animated Ranger* — https://opengameart.org/content/animated-ranger (`hero.lyra`, `ally.militia`)
    - *Animated Cleric* — https://opengameart.org/content/animated-cleric (`ally.paladin`, `enemy.necromancer`)
    - *Animated Rogue* — https://opengameart.org/content/animated-rogue (`ally.assassin`, `enemy.goblin`)
    - *Animated Wizard* — https://opengameart.org/content/animated-wizard (`enemy.dark_acolyte`, `enemy.shaman`)
    - *Animated Skeleton* — https://opengameart.org/content/animated-skeleton (`enemy.wraith`)
    - *Animated Minotaur* — https://opengameart.org/content/animated-minotaur (`enemy.orc_knight`, `enemy.boss_warlord`)
    - *Animated Statue* — https://opengameart.org/content/animated-statue (`enemy.golem`)

- **Flying Dragon Rework (`enemy.wyvern`)**
  - **Author**: ZaPaper (original Red Dragon), reworked by Jordan Irwin (AntumDeluge) for Stendhal
  - **Source**: https://opengameart.org/content/flying-dragon-rework
  - **License**: **CC-BY 3.0**

- **Animated Bat Sprite (`enemy.harpy`)**
  - **Author**: Bagzie / OpenGameArt community
  - **Source**: https://opengameart.org/content/bat-sprite
  - **License**: **CC0 / CC-BY 3.0** (OpenGameArt open license)

- **Dungeon Crawl 32x32 Tiles (`enemy.wolf` base warg sprite)**
  - **Author**: Dungeon Crawl Stone Soup / RLTiles contributors
  - **Source**: https://opengameart.org/content/dungeon-crawl-32x32-tiles-supplemental
  - **License**: **CC0 1.0 Universal (Public Domain)**

- **Explosion Animation Spritesheet (`vfx.explosion_sheet`, 64 frames)**
  - **Author**: StumpyStrust / OpenGameArt (`boom3.png`)
  - **Source**: https://opengameart.org/content/explosion-sheet
  - **License**: **CC0 1.0 Universal (Public Domain)**

## 3. Orchestral Medieval Fantasy Background Music (`.ogg`)
- **`bgm.menu` (`bgm_menu.ogg`) — "Medieval: The Old Tower Inn"**
  - **Author**: RandomMind (OpenGameArt)
  - **Source**: https://opengameart.org/content/medieval-the-old-tower-inn
  - **License**: **CC0 1.0 Universal (Public Domain)**
- **`bgm.battle` (`bgm_battle.ogg`) — "Battle Theme A"**
  - **Author**: cynicmusic (`pixelsphere.org`)
  - **Source**: https://opengameart.org/content/battle-theme-a
  - **License**: **CC0 1.0 Universal (Public Domain)**
- **`bgm.boss` (`bgm_boss.ogg`) — "Epic Boss Battle"**
  - **Author**: Juhani Junkala
  - **Source**: https://opengameart.org/content/boss-battle-music
  - **License**: **CC0 1.0 Universal (Public Domain)**
- **`bgm.victory` (`bgm_victory.ogg`) — "Victory Fanfare"**
  - **Author**: OpenGameArt contributor (`fanfare1.ogg`)
  - **Source**: https://opengameart.org/content/victory-fanfare
  - **License**: **CC0 1.0 Universal (Public Domain)**
- **`bgm.defeat` (`bgm_defeat.ogg`) — "Game Over Theme II"**
  - **Author**: Cleyton Kauffman (OpenGameArt)
  - **Source**: https://opengameart.org/content/game-over-theme-ii
  - **License**: **CC0 1.0 Universal (Public Domain)**

## 4. Original Project Assets (Title Splash, Projectiles, UI Icons, SFX)
- **`ui.title_bg`, `proj.*`, `icon.*`, and `sfx.*.wav` (14 sound effects)**:
  - **Origin**: Original stylized artwork and synthesized audio created in-repo (`tools/generate-assets.py`)
  - **License**: **CC0 1.0 Universal (Public Domain)**
"""
    (ASSETS_DIR / "ASSETS_CREDITS.md").write_text(credits.strip() + "\n", encoding="utf-8")


def build_review_sheets(scratch_dir: Path, spritesheets_meta: Dict[str, dict]):
    scratch_dir.mkdir(parents=True, exist_ok=True)

    def checker(w: int, h: int, cell: int = 16) -> Image.Image:
        yy, xx = np.mgrid[0:h, 0:w]
        bg = np.where((((xx // cell) + (yy // cell)) % 2)[:, :, None] == 0, [58, 66, 78], [44, 50, 60]).astype(np.uint8)
        return Image.fromarray(bg, "RGB").convert("RGBA")

    # 1. All 21 Kenney towers
    t_keys = [k for k in TOP_LEVEL_IMAGES if k.startswith("tower.")]
    tw, th = 148, 160
    sh = checker(tw * 7, th * 3)
    d = ImageDraw.Draw(sh)
    for i, k in enumerate(t_keys):
        r, c = divmod(i, 7)
        im = load_rgba(ASSETS_DIR / TOP_LEVEL_IMAGES[k].removeprefix("/assets/"))
        sh.alpha_composite(im, (c * tw + 10, r * th + 6))
        d.text((c * tw + 8, r * th + 138), k.removeprefix("tower."), fill=(242, 242, 242, 255))
    sh.convert("RGB").save(scratch_dir / "upgraded_towers.png")

    # 2. All 17 animated units (showing idle, walk, attack, death keyframes!)
    u_keys = [k for k in spritesheets_meta if k != "vfx.explosion_sheet"]
    cw, ch = 104, 108
    sh2 = checker(cw * 6, ch * len(u_keys))
    d2 = ImageDraw.Draw(sh2)
    for row_i, k in enumerate(u_keys):
        meta = spritesheets_meta[k]
        im = load_rgba(ASSETS_DIR / meta["url"].removeprefix("/assets/"))
        fw, fh = meta["frameWidth"], meta["frameHeight"]
        cols = im.width // fw
        anims = meta["anims"]
        sample_frames = [
            anims["idle"]["start"],
            anims["walk"]["start"],
            (anims["walk"]["start"] + anims["walk"]["end"]) // 2,
            (anims["attack"]["start"] + anims["attack"]["end"]) // 2,
            anims["death"]["end"] - 1 if anims["death"]["end"] > anims["death"]["start"] else anims["death"]["end"],
        ]
        d2.text((6, row_i * ch + 44), k.split(".")[1], fill=(248, 232, 160, 255))
        for ci, fidx in enumerate(sample_frames):
            fr, fc = divmod(fidx, cols)
            crop = im.crop((fc * fw, fr * fh, (fc + 1) * fw, (fr + 1) * fh))
            if crop.width > 96 or crop.height > 96:
                crop.thumbnail((96, 96), Image.Resampling.NEAREST)
            ox = (ci + 1) * cw + (cw - crop.width) // 2
            oy = row_i * ch + (ch - crop.height) // 2
            sh2.alpha_composite(crop, (ox, oy))
    sh2.convert("RGB").save(scratch_dir / "upgraded_units_anim.png")


def main():
    print("1/5 Building 18 animated spritesheets + 17 portrait previews...")
    spritesheets_meta = build_all_spritesheets()

    print("2/5 Building 21 Kenney Medieval RTS towers...")
    build_all_kenney_towers()

    print("3/5 Enhancing 6 biome maps with Kenney props & castles...")
    build_all_kenney_maps()

    print("4/5 Importing 5 orchestral CC0 OGG BGM tracks...")
    import_orchestral_bgm()

    print("5/5 Writing manifest.json & ASSETS_CREDITS.md...")
    write_manifest_and_credits(spritesheets_meta)

    scratch = Path(r"C:\Users\Nguyen thai tuan\.gemini\antigravity\brain\22d78420-dc12-4b09-a66b-cfd55985797c\scratch")
    if scratch.parent.exists():
        build_review_sheets(scratch, spritesheets_meta)
        print(f"Visual review sheets written to {scratch}")

    print("Import complete!")


if __name__ == "__main__":
    main()
