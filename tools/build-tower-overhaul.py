#!/usr/bin/env python3
"""
Kingdom Bastion TD — Medieval Fantasy Tower & Modular Turret Overhaul
Upgrades all 21 tower sprites to crisp 192x192 RGBA using the new `towers_tier3.jpg`
and `turrets_and_crystals.jpg` hand-painted master sheets, creates clean open-top
battle bases (`*_base.png`), extracts 6 rotating turrets/crystals, paints 4 smooth
anti-aliased mini medieval tower archers, and generates an intricate medieval rune seal.

Strict output scope: apps/client/public/assets/**
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent.parent
PAINTED_DIR = ROOT_DIR / "assets-packs" / "painted-art"
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"
TOWERS_DIR = ASSETS_DIR / "towers"
TURRETS_DIR = ASSETS_DIR / "turrets"

INK = (34, 24, 22, 255)


# =============================================================================
# 1. Chroma-Key Extraction (Zero White Halo, Zero Punched Snow/Marble)
# =============================================================================

def extract_transparent_from_white(
    crop_rgb: Image.Image,
    dist_thresh: float = 48.0,
    sat_thresh: float = 30.0,
    catch_interior_pure_white: bool = False,
    interior_min_lum: float = 246.0,
    interior_max_sat: float = 7.0,
) -> Image.Image:
    """Border-connected flood-fill white removal + anti-aliased edge matte un-premultiplication."""
    arr = np.array(crop_rgb.convert("RGB"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    wdist = np.sqrt((255.0 - r) ** 2 + (255.0 - g) ** 2 + (255.0 - b) ** 2)
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    cand = ((wdist < dist_thresh) & (sat < sat_thresh)).astype(np.uint8)
    _, labels = cv2.connectedComponents(cand, connectivity=4)
    border_labels = set(np.unique(labels[0, :]))
    border_labels.update(np.unique(labels[-1, :]))
    border_labels.update(np.unique(labels[:, 0]))
    border_labels.update(np.unique(labels[:, -1]))
    border_labels.discard(0)

    bg_mask = np.isin(labels, list(border_labels))

    if catch_interior_pure_white:
        pure_holes = (
            (r >= interior_min_lum)
            & (g >= interior_min_lum)
            & (b >= interior_min_lum)
            & (sat <= interior_max_sat)
        )
        bg_mask = bg_mask | pure_holes

    bg_u8 = bg_mask.astype(np.uint8)
    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    k5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    near_1 = (cv2.dilate(bg_u8, k3, iterations=1) > 0) & (~bg_mask)
    near_2 = (cv2.dilate(bg_u8, k5, iterations=1) > 0) & (~bg_mask) & (~near_1)

    alpha = np.where(bg_mask, 0.0, 1.0).astype(np.float32)
    f1 = np.clip((wdist - 14.0) / max(1.0, dist_thresh + 22.0), 0.0, 1.0)
    f2 = np.clip((wdist - 8.0) / max(1.0, dist_thresh + 10.0), 0.0, 1.0)
    alpha = np.where(near_1 & (sat < 42.0), np.minimum(alpha, f1), alpha)
    alpha = np.where(near_2 & (sat < 30.0) & (wdist < dist_thresh * 1.15), np.minimum(alpha, f2), alpha)

    # Un-premultiply white matte contamination on semi-transparent fringe
    rgb_out = arr.copy()
    semi = (alpha > 0.02) & (alpha < 0.98)
    safe_a = np.maximum(alpha, 0.22)
    for ch in range(3):
        unblended = (arr[:, :, ch] - (1.0 - alpha) * 255.0) / safe_a
        rgb_out[:, :, ch] = np.where(semi, np.clip(unblended, 0.0, 255.0), arr[:, :, ch])

    alpha_u8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    # Remove tiny stray dust speckles (< 16 px)
    fg_bin = (alpha_u8 > 24).astype(np.uint8)
    num_fg, fg_labels, stats, _ = cv2.connectedComponentsWithStats(fg_bin, connectivity=8)
    for lbl in range(1, num_fg):
        if stats[lbl, cv2.CC_STAT_AREA] < 16:
            alpha_u8[fg_labels == lbl] = 0

    return Image.fromarray(np.dstack([np.clip(rgb_out, 0, 255).astype(np.uint8), alpha_u8]), mode="RGBA")


def extract_glowing_crystal(crop_rgb: Image.Image, outer_thresh: float = 115.0) -> Image.Image:
    """
    Color-to-alpha un-premultiplication for glowing pastel crystals painted on pure white:
    Preserves solid crystal core & rune shards at 100% opacity while converting the surrounding
    pastel purple/cyan halo into silky translucent glow with ZERO white matte box!
    """
    arr = np.array(crop_rgb.convert("RGB"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    wdist = np.sqrt((255.0 - r) ** 2 + (255.0 - g) ** 2 + (255.0 - b) ** 2)

    bg_cand = (wdist < outer_thresh).astype(np.uint8)
    _, labels = cv2.connectedComponents(bg_cand, connectivity=4)
    border_labels = set(np.unique(labels[0, :]))
    border_labels.update(np.unique(labels[-1, :]))
    border_labels.update(np.unique(labels[:, 0]))
    border_labels.update(np.unique(labels[:, -1]))
    border_labels.discard(0)
    outer_region = np.isin(labels, list(border_labels))

    glow_a = np.clip((wdist - 10.0) / max(32.0, outer_thresh * 0.85), 0.0, 1.0) ** 1.35
    alpha = np.where(outer_region, glow_a, 1.0).astype(np.float32)
    # Smooth tiny seams right at core/glow boundary
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.6)
    alpha = np.where((~outer_region), np.maximum(alpha, 0.96), alpha)
    alpha = np.where(wdist < 10.0, 0.0, alpha)

    # Recover pure vivid glow RGB by un-blending white background
    rgb_out = arr.copy()
    semi = (alpha > 0.01) & (alpha < 0.99)
    safe_a = np.maximum(alpha, 0.16)
    for ch in range(3):
        pure = (arr[:, :, ch] - (1.0 - alpha) * 255.0) / safe_a
        rgb_out[:, :, ch] = np.where(semi, np.clip(pure, 0.0, 255.0), arr[:, :, ch])

    alpha_u8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([np.clip(rgb_out, 0, 255).astype(np.uint8), alpha_u8]), mode="RGBA")


def split_grid(img: Image.Image, cols: int, rows: int, margin: int = 3) -> List[List[Image.Image]]:
    cw, ch = img.width // cols, img.height // rows
    return [
        [img.crop((c * cw + margin, r * ch + margin, (c + 1) * cw - margin, (r + 1) * ch - margin)) for c in range(cols)]
        for r in range(rows)
    ]


def fit_rgba_square(
    sprite: Image.Image,
    out_size: int = 192,
    fill_ratio: float = 0.92,
    bottom_pad_ratio: float = 0.04,
    ref_bbox: Optional[Tuple[int, int, int, int]] = None,
) -> Image.Image:
    """
    Tight-crops sprite (or uses ref_bbox so open-top *_base aligns 1:1 with full tower!)
    and bottom-anchors cleanly inside out_size x out_size.
    """
    bbox = ref_bbox if ref_bbox is not None else sprite.getbbox()
    if bbox:
        sprite = sprite.crop(bbox)
    max_dim = out_size * fill_ratio
    scale = min(max_dim / max(1, sprite.width), max_dim / max(1, sprite.height))
    nw = max(1, int(round(sprite.width * scale)))
    nh = max(1, int(round(sprite.height * scale)))
    resized = sprite.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    ox = (out_size - nw) // 2
    oy = int(round(out_size * (1.0 - bottom_pad_ratio) - nh))
    oy = max(0, min(out_size - nh, oy))
    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def fit_centered_rgba(sprite: Image.Image, out_size: int = 128, fill_ratio: float = 0.88) -> Image.Image:
    bbox = sprite.getbbox()
    if bbox:
        sprite = sprite.crop(bbox)
    max_dim = out_size * fill_ratio
    scale = min(max_dim / max(1, sprite.width), max_dim / max(1, sprite.height))
    nw = max(1, int(round(sprite.width * scale)))
    nh = max(1, int(round(sprite.height * scale)))
    resized = sprite.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((out_size - nw) // 2, (out_size - nh) // 2))
    return canvas


# =============================================================================
# 2. Surgical Open-Top Battle Bases (Preserving 100% of Painted Stonework!)
# =============================================================================

def make_open_base_artillery_1(raw_rgba: Image.Image) -> Image.Image:
    """Removes static iron cannon from artillery_1 (506x506) & paints recessed medieval timber/stone turret deck."""
    im = raw_rgba.copy()
    arr = np.array(im)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = 249.0, 232.0
    # Erase static cannon rising above the back stone parapet rim
    outer_el = ((xx - cx) / 118.0) ** 2 + ((yy - (cy + 3)) / 56.0) ** 2
    erase_mask = (yy < cy + 4) & (outer_el > 1.0)
    # Also erase inside inner parapet cavity where cannon carriage sits
    inner_el = ((xx - cx) / 92.0) ** 2 + ((yy - (cy + 3)) / 44.0) ** 2
    erase_mask = erase_mask | (inner_el < 1.0)
    arr[erase_mask] = 0
    im = Image.fromarray(arr, "RGBA")

    # Paint matching recessed medieval stone & timber circular turret deck inside the parapet!
    deck = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(deck)
    # Inner parapet rim wall shadow (back half)
    d.ellipse((cx - 94, cy - 44, cx + 94, cy + 49), fill=(96, 86, 74, 255), outline=(44, 36, 32, 255), width=4)
    # Recessed wooden/stone turntable floor
    d.ellipse((cx - 88, cy - 34, cx + 88, cy + 48), fill=(134, 118, 96, 255), outline=(64, 52, 42, 255), width=3)
    # Subtle concentric iron/wood plank rings & swivel pivot ring
    for px in range(int(cx - 72), int(cx + 76), 24):
        d.line([(px, cy - 30), (px, cy + 44)], fill=(96, 82, 66, 150), width=2)
    d.ellipse((cx - 56, cy - 19, cx + 56, cy + 32), outline=(86, 76, 66, 210), width=4)
    d.ellipse((cx - 24, cy - 4, cx + 24, cy + 18), fill=(108, 102, 94, 255), outline=(48, 42, 38, 255), width=3)
    # Clip deck strictly to inner parapet ellipse so front stone parapet stays 100% original hand-painted art!
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse((cx - 93, cy - 42, cx + 93, cy + 48), fill=255)
    im.paste(deck, (0, 0), mask)
    return im


def make_open_base_artillery_2(raw_rgba: Image.Image) -> Image.Image:
    """Removes static gold-banded cannon from artillery_2 (506x506) & paints matching riveted iron turret pit."""
    im = raw_rgba.copy()
    arr = np.array(im)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = 251.0, 210.0
    outer_el = ((xx - cx) / 118.0) ** 2 + ((yy - (cy + 4)) / 54.0) ** 2
    inner_el = ((xx - cx) / 90.0) ** 2 + ((yy - (cy + 3)) / 42.0) ** 2
    erase_mask = ((yy < cy + 4) & (outer_el > 1.0)) | (inner_el < 1.0)
    arr[erase_mask] = 0
    im = Image.fromarray(arr, "RGBA")

    deck = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(deck)
    # Dark steel turret well + golden geared bearing ring
    d.ellipse((cx - 92, cy - 42, cx + 92, cy + 45), fill=(68, 72, 80, 255), outline=(36, 36, 44, 255), width=4)
    d.ellipse((cx - 84, cy - 32, cx + 84, cy + 43), fill=(96, 102, 112, 255), outline=(48, 50, 58, 255), width=3)
    d.ellipse((cx - 58, cy - 20, cx + 58, cy + 31), fill=(78, 82, 92, 255), outline=(186, 142, 62, 240), width=5)
    d.ellipse((cx - 26, cy - 6, cx + 26, cy + 17), fill=(116, 110, 98, 255), outline=(44, 40, 38, 255), width=3)
    # Rivet dots around bearing ring
    for i in range(8):
        ang = i * math.pi / 4.0
        rx, ry = cx + math.cos(ang) * 70, cy + 6 + math.sin(ang) * 30
        d.ellipse((rx - 4, ry - 3, rx + 4, ry + 3), fill=(178, 152, 96, 255), outline=(38, 34, 34, 255), width=1)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse((cx - 91, cy - 41, cx + 91, cy + 44), fill=255)
    im.paste(deck, (0, 0), mask)
    return im


def make_open_base_artillery_4a(raw_rgba: Image.Image) -> Image.Image:
    """Removes static dragon head from artillery_4a (506x506) & paints glowing molten magma turret hearth."""
    im = raw_rgba.copy()
    arr = np.array(im)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy = 250.0, 218.0
    # Erase dragon head rising above the spiked crown (keeping left/right obsidian crown spikes!)
    above_crown = (yy < 194) & (xx > 154) & (xx < 362)
    upper_body = (yy < 166)
    inner_pit = ((xx - cx) / 86.0) ** 2 + ((yy - (cy - 2)) / 40.0) ** 2 < 1.0
    arr[above_crown | upper_body | inner_pit] = 0
    im = Image.fromarray(arr, "RGBA")

    # Paint molten volcanic hearth pit recessed behind the front spiked iron rim!
    hearth = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(hearth)
    d.ellipse((cx - 88, cy - 44, cx + 88, cy + 38), fill=(62, 42, 40, 255), outline=(32, 22, 22, 255), width=5)
    d.ellipse((cx - 76, cy - 34, cx + 76, cy + 32), fill=(196, 62, 18, 255), outline=(44, 24, 20, 255), width=3)
    d.ellipse((cx - 58, cy - 24, cx + 58, cy + 24), fill=(255, 134, 28, 255))
    d.ellipse((cx - 36, cy - 14, cx + 36, cy + 14), fill=(255, 214, 72, 255))
    # Dark iron turret mount cross-bars over lava hearth
    d.line([(cx - 72, cy - 2), (cx + 72, cy - 2)], fill=(58, 42, 38, 255), width=9)
    d.line([(cx, cy - 32), (cx, cy + 28)], fill=(58, 42, 38, 255), width=9)
    d.ellipse((cx - 24, cy - 12, cx + 24, cy + 10), fill=(76, 54, 48, 255), outline=(32, 22, 20, 255), width=3)

    # Composite hearth BEHIND the front spiked parapet lip (y > 214 stays in front!)
    hearth_arr = np.array(hearth)
    front_wall_keep = (yy > 218) & (np.array(raw_rgba)[:, :, 3] > 200)
    # Keep front jagged bronze teeth & rim intact over the front edge of the hearth
    base_arr = np.array(im)
    orig_arr = np.array(raw_rgba)
    # Restore front crown spikes cleanly
    front_crown = (yy >= 202) & (yy <= 255) & (((xx - cx) / 108.0) ** 2 + ((yy - 226.0) / 52.0) ** 2 > 0.62) & (orig_arr[:, :, 3] > 180)
    comp = Image.alpha_composite(hearth, im)
    comp_arr = np.array(comp)
    comp_arr[front_crown] = orig_arr[front_crown]
    return Image.fromarray(comp_arr, "RGBA")


def make_open_base_archer_4a(raw_rgba: Image.Image) -> Image.Image:
    """Removes static top ballista from archer_4a (506x506) keeping marble crenellations & golden parapet."""
    im = raw_rgba.copy()
    arr = np.array(im)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w]
    orig_arr = np.array(raw_rgba)

    cx, cy = 254.0, 122.0
    # Cleanly erase the entire static crossbow & any stray bowstring pixels inside/above the inner roof deck
    inner_diamond = (np.abs(xx - cx) / 72.0 + np.abs(yy - cy) / 36.0) < 1.0
    above_roof_air = (yy < 116) & (xx >= 198) & (xx <= 328)
    arr[inner_diamond | above_roof_air] = 0
    im = Image.fromarray(arr, "RGBA")

    # Paint matching recessed marble roof deck + crisp rear marble parapet rim + golden ballista swivel mount!
    deck = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(deck)
    # Recessed marble stone floor strictly inside the parapet walls
    floor_poly = [(cx, cy - 28), (cx + 76, cy + 2), (cx, cy + 34), (cx - 76, cy + 2)]
    d.polygon(floor_poly, fill=(198, 190, 174, 255), outline=(72, 64, 56, 255))
    # Subtle stone paving grid
    d.line([(cx - 36, cy - 13), (cx + 36, cy + 17)], fill=(144, 136, 122, 180), width=2)
    d.line([(cx + 36, cy - 13), (cx - 36, cy + 17)], fill=(144, 136, 122, 180), width=2)

    # Matching hand-painted style rear white-marble battlement wall (sits cleanly behind the deck!)
    back_l = [(cx - 76, cy + 2), (cx - 76, cy - 14), (cx, cy - 42), (cx, cy - 26)]
    back_r = [(cx, cy - 42), (cx + 76, cy - 14), (cx + 76, cy + 2), (cx, cy - 26)]
    d.polygon(back_l, fill=(214, 208, 196, 255), outline=(66, 58, 52, 255))
    d.polygon(back_r, fill=(186, 178, 166, 255), outline=(66, 58, 52, 255))
    # Rear center white marble merlon cap with warm golden trim matching the side crenellations!
    merlon = [(cx - 18, cy - 35), (cx, cy - 44), (cx + 18, cy - 35), (cx + 18, cy - 22), (cx, cy - 14), (cx - 18, cy - 22)]
    d.polygon(merlon, fill=(228, 222, 210, 255), outline=(62, 54, 48, 255))
    d.line([(cx - 16, cy - 34), (cx, cy - 42), (cx + 16, cy - 34)], fill=(218, 182, 92, 255), width=3)

    # Circular gilded brass swivel mount for turret.ballista
    d.ellipse((cx - 30, cy - 10, cx + 30, cy + 18), fill=(176, 138, 66, 255), outline=(58, 44, 30, 255), width=3)
    d.ellipse((cx - 16, cy - 3, cx + 16, cy + 11), fill=(214, 174, 88, 255), outline=(66, 48, 32, 255), width=2)

    # Composite deck behind the front & side marble walls (never restoring the old crossbow center pedestal!)
    comp = Image.alpha_composite(deck, im)
    comp_arr = np.array(comp)
    front_wall = (yy >= 134) & (~((np.abs(xx - cx) / 52.0 + np.abs(yy - cy) / 26.0) < 1.0)) & (orig_arr[:, :, 3] > 180)
    comp_arr[front_wall] = orig_arr[front_wall]
    return Image.fromarray(comp_arr, "RGBA")


# =============================================================================
# 3. Painterly Mini Medieval Tower Archers (64x64 Smooth Anti-Aliased RGBA)
# =============================================================================

def paint_medieval_tower_archer(shooting: bool = False, venom: bool = False) -> Image.Image:
    """
    Renders a crisp, painterly Kingdom Rush-style hooded medieval bowman facing RIGHT
    at 4x supersampling (256x256 -> Lanczos 64x64) so it matches our painted towers seamlessly!
    """
    W = 256
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    cloak_dark = (32, 92, 46, 255) if venom else (46, 86, 48, 255)
    cloak_mid = (52, 146, 68, 255) if venom else (74, 124, 62, 255)
    cloak_hi = (92, 194, 96, 255) if venom else (112, 162, 86, 255)
    hood_trim = (146, 246, 118, 255) if venom else (218, 176, 82, 255)
    skin = (234, 194, 160, 255)
    leather = (114, 74, 44, 255)
    bow_wood = (168, 112, 54, 255) if not venom else (88, 132, 62, 255)

    lean = 10 if shooting else 0

    # Quiver with feathered arrows peeking behind left shoulder
    d.polygon([(52 + lean, 124), (84 + lean, 112), (98 + lean, 186), (68 + lean, 192)], fill=leather, outline=INK)
    for ax, ay in [(58, 96), (70, 92), (80, 98)]:
        d.line([(ax + lean, ay), (ax + 12 + lean, ay + 30)], fill=(198, 152, 88, 255), width=5)
        f_col = (106, 248, 96, 255) if venom else (238, 234, 220, 255)
        d.polygon([(ax - 6 + lean, ay + 2), (ax + 4 + lean, ay - 6), (ax + 8 + lean, ay + 12)], fill=f_col, outline=INK)

    # Flowing cloak & torso
    body_pts = [
        (64 + lean, 224),
        (76 + lean, 134),
        (146 + lean, 130),
        (158 + lean, 224),
    ]
    d.polygon(body_pts, fill=cloak_mid, outline=INK)
    d.polygon([(76 + lean, 134), (112 + lean, 132), (104 + lean, 222), (64 + lean, 224)], fill=cloak_dark)
    d.line(body_pts + [body_pts[0]], fill=INK, width=7)
    # Leather belt & buckle
    d.rectangle((72 + lean, 184, 152 + lean, 202), fill=leather, outline=INK, width=5)
    d.rectangle((112 + lean, 182, 132 + lean, 204), fill=(238, 196, 78, 255), outline=INK, width=4)

    # Hooded medieval head (3/4 facing RIGHT)
    hx, hy = 114 + lean, 96
    # Outer hood silhouette
    hood_pts = [
        (hx - 54, hy + 28),
        (hx - 46, hy - 34),
        (hx - 6, hy - 58),
        (hx + 38, hy - 44),
        (hx + 46, hy + 18),
        (hx + 16, hy + 40),
        (hx - 36, hy + 38),
    ]
    d.polygon(hood_pts, fill=cloak_mid, outline=INK)
    d.polygon([(hx - 38, hy - 26), (hx - 4, hy - 52), (hx + 32, hy - 38), (hx + 12, hy - 12)], fill=cloak_hi)
    d.line(hood_pts + [hood_pts[0]], fill=INK, width=7)
    # Golden/emerald hood trim along front edge
    d.line([(hx + 28, hy - 38), (hx + 42, hy + 14), (hx + 14, hy + 34)], fill=hood_trim, width=6)

    # Expressive face inside hood shadow
    d.ellipse((hx - 10, hy - 24, hx + 40, hy + 26), fill=skin, outline=INK, width=5)
    # Focused eyes looking right
    d.ellipse((hx + 16, hy - 6, hx + 28, hy + 6), fill=(32, 24, 22, 255))
    d.ellipse((hx + 19, hy - 5, hx + 23, hy - 1), fill=(255, 255, 255, 230))
    # Brow
    d.line([(hx + 12, hy - 12), (hx + 32, hy - 8)], fill=INK, width=5)

    # Bow arm & recurve medieval bow (idle vs taut drawn shoot pose!)
    bx = 166 + (16 if shooting else 0)
    by = 152
    # Extended front arm
    d.line([(132 + lean, 148), (bx + 6, by)], fill=cloak_hi, width=20)
    d.line([(132 + lean, 148), (bx + 6, by)], fill=INK, width=5)

    # Bowstring
    string_pull_x = bx - (38 if shooting else 10)
    d.line([(bx - 6, by - 58), (string_pull_x, by), (bx - 6, by + 58)], fill=(238, 232, 214, 240), width=4)

    # Carved recurve bow stave
    bow_pts = [
        (bx - 10, by - 62),
        (bx + 18, by - 36),
        (bx + 26, by),
        (bx + 18, by + 36),
        (bx - 10, by + 62),
    ]
    d.line(bow_pts, fill=INK, width=18, joint="curve")
    d.line(bow_pts, fill=bow_wood, width=10, joint="curve")
    d.line([(bx + 16, by - 26), (bx + 24, by), (bx + 16, by + 26)], fill=(234, 192, 92, 255), width=5)

    # Arrow nocked & glowing when shooting!
    if shooting:
        # Pulling hand
        d.ellipse((string_pull_x - 10, by - 10, string_pull_x + 12, by + 12), fill=skin, outline=INK, width=4)
        tip_x = bx + 48
        d.line([(string_pull_x, by), (tip_x, by)], fill=(186, 134, 72, 255), width=8)
        tip_col = (102, 255, 92, 255) if venom else (255, 224, 96, 255)
        if venom:
            glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
            ImageDraw.Draw(glow).ellipse((tip_x - 24, by - 24, tip_x + 24, by + 24), fill=(96, 255, 86, 130))
            img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(8)))
            d = ImageDraw.Draw(img)
        d.polygon([(tip_x - 14, by - 12), (tip_x + 12, by), (tip_x - 14, by + 12)], fill=tip_col, outline=INK)
    else:
        # Rested arrow angled diagonally
        d.line([(bx - 16, by + 10), (bx + 36, by - 12)], fill=(186, 134, 72, 255), width=6)
        tip_col = (102, 255, 92, 255) if venom else (218, 226, 238, 255)
        d.polygon([(bx + 26, by - 16), (bx + 44, by - 16), (bx + 34, by - 2)], fill=tip_col, outline=INK)

    # Clean outer silhouette ink pass
    arr = np.array(img)
    alpha = arr[:, :, 3]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    dil = cv2.dilate(alpha, k, iterations=1)
    stroke = np.zeros_like(arr)
    stroke[:, :, :3] = INK[:3]
    stroke[:, :, 3] = np.clip(dil.astype(np.float32) * 0.92, 0, 255).astype(np.uint8)
    comp = Image.alpha_composite(Image.fromarray(stroke, "RGBA"), img)
    return comp.resize((64, 64), Image.Resampling.LANCZOS)


# =============================================================================
# 4. Intricate Medieval Arcane Rune Seal (192x192 Tintable White-Gold RGBA)
# =============================================================================

def paint_medieval_rune_seal() -> Image.Image:
    """
    Renders a crisp, luminous white-gold medieval magic circle with geometric arcane
    star rays & 16 etched runic glyphs at 4x supersampling (768x768 -> 192x192 Lanczos).
    Designed in pure white/warm-ivory so Phaser `.setTint(hex)` colors it cleanly for any element!
    """
    W = 768
    cx = cy = W / 2.0
    base = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)

    bright = (255, 252, 244, 245)
    soft = (255, 246, 224, 175)
    faint = (255, 244, 216, 105)

    # Concentric filigree rings
    for rad, lw, col in [
        (348, 8, bright),
        (332, 4, soft),
        (264, 7, bright),
        (248, 3, soft),
        (158, 5, soft),
        (96, 4, faint),
    ]:
        d.ellipse((cx - rad, cy - rad, cx + rad, cy + rad), outline=col, width=lw)

    # 8-point sacred medieval star (two rotated inscribed squares)
    for rot_deg in (0.0, 45.0):
        pts = []
        for k in range(4):
            ang = math.radians(rot_deg + k * 90.0)
            pts.append((cx + math.cos(ang) * 262, cy + math.sin(ang) * 262))
        d.line(pts + [pts[0]], fill=bright, width=6)

    # 16 radiating diamond tick marks & etched angular runes between r=268 and r=328
    rune_glyphs = [
        [(-9, -16), (0, 0), (9, -16), (0, 0), (0, 18)],
        [(-8, 16), (-8, -16), (9, -4), (-8, 6)],
        [(0, -18), (0, 18), (-10, 4), (10, -4)],
        [(-9, -14), (9, -14), (-9, 14), (9, 14)],
        [(0, -18), (11, 0), (0, 18), (-11, 0), (0, -18)],
        [(-8, -16), (8, 0), (-8, 16)],
        [(0, -18), (0, 18), (10, 6)],
        [(-9, -16), (0, -6), (9, -16), (0, -6), (0, 16)],
    ]
    for i in range(16):
        ang = i * (2 * math.pi / 16.0)
        ca, sa = math.cos(ang), math.sin(ang)
        # Cardinal diamond node on outer ring
        if i % 2 == 0:
            nx, ny = cx + ca * 340, cy + sa * 340
            d.ellipse((nx - 9, ny - 9, nx + 9, ny + 9), fill=bright)
            # Fine radial ray to inner circle
            d.line([(cx + ca * 98, cy + sa * 98), (cx + ca * 262, cy + sa * 262)], fill=faint, width=3)
        # Etched rune centered at r=298 rotated tangentially
        rcx, rcy = cx + ca * 298, cy + sa * 298
        tx, ty = -sa, ca  # tangent
        rx_v, ry_v = ca, sa  # radial
        glyph = rune_glyphs[i % len(rune_glyphs)]
        g_pts = [(rcx + gx * tx + gy * rx_v, rcy + gx * ty + gy * ry_v) for gx, gy in glyph]
        d.line(g_pts, fill=bright, width=5, joint="curve")

    # Soft luminous outer glow layer (additive-friendly!)
    glow = base.filter(ImageFilter.GaussianBlur(radius=10))
    g_arr = np.array(glow, dtype=np.float32)
    g_arr[:, :, 3] = np.clip(g_arr[:, :, 3] * 0.72, 0, 255)
    comp = Image.alpha_composite(Image.fromarray(g_arr.astype(np.uint8), "RGBA"), base)
    return comp.resize((192, 192), Image.Resampling.LANCZOS)


# =============================================================================
# 5. Main Pipeline: Extract, Composite, Save, Update Manifest & QA Contact Sheet
# =============================================================================

def main():
    TOWERS_DIR.mkdir(parents=True, exist_ok=True)
    TURRETS_DIR.mkdir(parents=True, exist_ok=True)

    print("1/5 Extracting 6 painted turrets & floating crystals (128x128 RGBA)...")
    tc_grid = split_grid(Image.open(PAINTED_DIR / "turrets_and_crystals.jpg").convert("RGB"), 3, 2, margin=4)

    turret_cannon_1 = extract_transparent_from_white(tc_grid[0][0], dist_thresh=46, sat_thresh=28)
    turret_cannon_2 = extract_transparent_from_white(tc_grid[0][1], dist_thresh=46, sat_thresh=28)
    turret_dragon   = extract_transparent_from_white(tc_grid[0][2], dist_thresh=46, sat_thresh=28)
    turret_ballista = extract_transparent_from_white(
        tc_grid[1][0], dist_thresh=46, sat_thresh=28, catch_interior_pure_white=True, interior_min_lum=244.0, interior_max_sat=10.0
    )
    crystal_arcane  = extract_glowing_crystal(tc_grid[1][1], outer_thresh=115.0)
    crystal_frost   = extract_glowing_crystal(tc_grid[1][2], outer_thresh=56.0)

    turret_imgs = {
        "cannon_1.png":       fit_centered_rgba(turret_cannon_1, 128, 0.90),
        "cannon_2.png":       fit_centered_rgba(turret_cannon_2, 128, 0.90),
        "dragon_mortar.png":  fit_centered_rgba(turret_dragon, 128, 0.92),
        "ballista.png":       fit_centered_rgba(turret_ballista, 128, 0.90),
        "crystal_arcane.png": fit_centered_rgba(crystal_arcane, 128, 0.90),
        "crystal_frost.png":  fit_centered_rgba(crystal_frost, 128, 0.90),
    }
    for fname, im in turret_imgs.items():
        im.save(TURRETS_DIR / fname, format="PNG", optimize=True)

    print("2/5 Painting 4 smooth mini medieval tower archers (64x64) & rune seal (192x192)...")
    paint_medieval_tower_archer(shooting=False, venom=False).save(TURRETS_DIR / "archer_idle.png", format="PNG", optimize=True)
    paint_medieval_tower_archer(shooting=True,  venom=False).save(TURRETS_DIR / "archer_shoot.png", format="PNG", optimize=True)
    paint_medieval_tower_archer(shooting=False, venom=True).save(TURRETS_DIR / "venom_archer_idle.png", format="PNG", optimize=True)
    paint_medieval_tower_archer(shooting=True,  venom=True).save(TURRETS_DIR / "venom_archer_shoot.png", format="PNG", optimize=True)
    paint_medieval_rune_seal().save(TURRETS_DIR / "rune_seal.png", format="PNG", optimize=True)

    print("3/5 Upgrading all 21 towers to crisp 192x192 RGBA + brand-new Tier-3 + 6 open-top bases...")
    # Tower slot (192x192)
    ps_grid = split_grid(Image.open(PAINTED_DIR / "portraits_and_slot.jpg").convert("RGB"), 2, 2, margin=4)
    slot_rgba = extract_transparent_from_white(ps_grid[1][1], dist_thresh=44, sat_thresh=28)
    fit_rgba_square(slot_rgba, 192, fill_ratio=0.90, bottom_pad_ratio=0.07).save(TOWERS_DIR / "slot.png", format="PNG", optimize=True)

    # New Tier-3 master sheet (towers_tier3.jpg)
    t3_grid = split_grid(Image.open(PAINTED_DIR / "towers_tier3.jpg").convert("RGB"), 2, 2, margin=4)
    t3_archer_rgba    = extract_transparent_from_white(t3_grid[0][0], dist_thresh=46, sat_thresh=28)
    t3_barracks_rgba  = extract_transparent_from_white(t3_grid[0][1], dist_thresh=46, sat_thresh=28, catch_interior_pure_white=True)
    t3_mage_base_rgba = extract_transparent_from_white(t3_grid[1][0], dist_thresh=46, sat_thresh=28)
    t3_art_base_rgba  = extract_transparent_from_white(t3_grid[1][1], dist_thresh=46, sat_thresh=28)

    # Save Tier-3 Archer & Barracks directly
    fit_rgba_square(t3_archer_rgba, 192, fill_ratio=0.92, bottom_pad_ratio=0.04).save(TOWERS_DIR / "archer_3.png", format="PNG", optimize=True)
    fit_rgba_square(t3_barracks_rgba, 192, fill_ratio=0.92, bottom_pad_ratio=0.04).save(TOWERS_DIR / "barracks_3.png", format="PNG", optimize=True)

    # Tier-3 Mage: open chalice base + complete UI thumbnail with crystal_arcane floating above chalice!
    mage3_base_192 = fit_rgba_square(t3_mage_base_rgba, 192, fill_ratio=0.86, bottom_pad_ratio=0.04)
    mage3_base_192.save(TOWERS_DIR / "mage_3_base.png", format="PNG", optimize=True)
    mage3_ui = mage3_base_192.copy()
    crys_thumb = turret_imgs["crystal_arcane.png"].resize((62, 62), Image.Resampling.LANCZOS)
    mage3_ui.alpha_composite(crys_thumb, (65, 2))
    mage3_ui.save(TOWERS_DIR / "mage_3.png", format="PNG", optimize=True)

    # Tier-3 Artillery: open geared bastion base + complete UI thumbnail with cannon_2 perched on turret ring!
    art3_base_192 = fit_rgba_square(t3_art_base_rgba, 192, fill_ratio=0.86, bottom_pad_ratio=0.04)
    art3_base_192.save(TOWERS_DIR / "artillery_3_base.png", format="PNG", optimize=True)
    art3_ui = art3_base_192.copy()
    can2_thumb = turret_imgs["cannon_2.png"].resize((96, 96), Image.Resampling.LANCZOS)
    art3_ui.alpha_composite(can2_thumb, (52, 20))
    art3_ui.save(TOWERS_DIR / "artillery_3.png", format="PNG", optimize=True)

    # Re-extract T1, T2, T4A, T4B from the 4 painted sheets at full crisp 192x192 + build 4 surgical open-top bases!
    # ARCHER
    ag = split_grid(Image.open(PAINTED_DIR / "towers_archer.jpg").convert("RGB"), 2, 2, margin=4)
    a1 = extract_transparent_from_white(ag[0][0], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=True)
    a2 = extract_transparent_from_white(ag[0][1], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=True)
    a4a = extract_transparent_from_white(ag[1][0], dist_thresh=44, sat_thresh=26)
    a4b = extract_transparent_from_white(ag[1][1], dist_thresh=46, sat_thresh=28, catch_interior_pure_white=True)
    fit_rgba_square(a1, 192, fill_ratio=0.84, bottom_pad_ratio=0.05).save(TOWERS_DIR / "archer_1.png", format="PNG", optimize=True)
    fit_rgba_square(a2, 192, fill_ratio=0.88, bottom_pad_ratio=0.04).save(TOWERS_DIR / "archer_2.png", format="PNG", optimize=True)
    a4a_bbox = a4a.getbbox()
    fit_rgba_square(a4a, 192, fill_ratio=0.95, bottom_pad_ratio=0.03, ref_bbox=a4a_bbox).save(TOWERS_DIR / "archer_4a.png", format="PNG", optimize=True)
    fit_rgba_square(make_open_base_archer_4a(a4a), 192, fill_ratio=0.95, bottom_pad_ratio=0.03, ref_bbox=a4a_bbox).save(
        TOWERS_DIR / "archer_4a_base.png", format="PNG", optimize=True
    )
    fit_rgba_square(a4b, 192, fill_ratio=0.95, bottom_pad_ratio=0.03).save(TOWERS_DIR / "archer_4b.png", format="PNG", optimize=True)

    # BARRACKS
    bg = split_grid(Image.open(PAINTED_DIR / "towers_barracks.jpg").convert("RGB"), 2, 2, margin=4)
    b1 = extract_transparent_from_white(bg[0][0], dist_thresh=48, sat_thresh=30)
    b2 = extract_transparent_from_white(bg[0][1], dist_thresh=48, sat_thresh=30)
    b4a = extract_transparent_from_white(bg[1][0], dist_thresh=44, sat_thresh=26)
    b4b = extract_transparent_from_white(bg[1][1], dist_thresh=46, sat_thresh=28)
    fit_rgba_square(b1, 192, fill_ratio=0.84, bottom_pad_ratio=0.05).save(TOWERS_DIR / "barracks_1.png", format="PNG", optimize=True)
    fit_rgba_square(b2, 192, fill_ratio=0.88, bottom_pad_ratio=0.04).save(TOWERS_DIR / "barracks_2.png", format="PNG", optimize=True)
    fit_rgba_square(b4a, 192, fill_ratio=0.95, bottom_pad_ratio=0.03).save(TOWERS_DIR / "barracks_4a.png", format="PNG", optimize=True)
    fit_rgba_square(b4b, 192, fill_ratio=0.95, bottom_pad_ratio=0.03).save(TOWERS_DIR / "barracks_4b.png", format="PNG", optimize=True)

    # MAGE
    mg = split_grid(Image.open(PAINTED_DIR / "towers_mage.jpg").convert("RGB"), 2, 2, margin=4)
    m1 = extract_transparent_from_white(mg[0][0], dist_thresh=48, sat_thresh=30)
    m2 = extract_transparent_from_white(mg[0][1], dist_thresh=46, sat_thresh=28)
    m4a = extract_transparent_from_white(mg[1][0], dist_thresh=44, sat_thresh=26)
    m4b = extract_transparent_from_white(mg[1][1], dist_thresh=38, sat_thresh=22)
    fit_rgba_square(m1, 192, fill_ratio=0.85, bottom_pad_ratio=0.05).save(TOWERS_DIR / "mage_1.png", format="PNG", optimize=True)
    fit_rgba_square(m2, 192, fill_ratio=0.90, bottom_pad_ratio=0.04).save(TOWERS_DIR / "mage_2.png", format="PNG", optimize=True)
    fit_rgba_square(m4a, 192, fill_ratio=0.95, bottom_pad_ratio=0.03).save(TOWERS_DIR / "mage_4a.png", format="PNG", optimize=True)
    fit_rgba_square(m4b, 192, fill_ratio=0.95, bottom_pad_ratio=0.03).save(TOWERS_DIR / "mage_4b.png", format="PNG", optimize=True)

    # ARTILLERY
    rg = split_grid(Image.open(PAINTED_DIR / "towers_artillery.jpg").convert("RGB"), 2, 2, margin=4)
    r1 = extract_transparent_from_white(rg[0][0], dist_thresh=48, sat_thresh=30)
    r2 = extract_transparent_from_white(rg[0][1], dist_thresh=48, sat_thresh=30)
    r4a = extract_transparent_from_white(rg[1][0], dist_thresh=46, sat_thresh=28)
    r4b = extract_transparent_from_white(rg[1][1], dist_thresh=44, sat_thresh=26)

    r1_bbox = r1.getbbox()
    fit_rgba_square(r1, 192, fill_ratio=0.86, bottom_pad_ratio=0.05, ref_bbox=r1_bbox).save(TOWERS_DIR / "artillery_1.png", format="PNG", optimize=True)
    fit_rgba_square(make_open_base_artillery_1(r1), 192, fill_ratio=0.86, bottom_pad_ratio=0.05, ref_bbox=r1_bbox).save(
        TOWERS_DIR / "artillery_1_base.png", format="PNG", optimize=True
    )

    r2_bbox = r2.getbbox()
    fit_rgba_square(r2, 192, fill_ratio=0.90, bottom_pad_ratio=0.04, ref_bbox=r2_bbox).save(TOWERS_DIR / "artillery_2.png", format="PNG", optimize=True)
    fit_rgba_square(make_open_base_artillery_2(r2), 192, fill_ratio=0.90, bottom_pad_ratio=0.04, ref_bbox=r2_bbox).save(
        TOWERS_DIR / "artillery_2_base.png", format="PNG", optimize=True
    )

    r4a_bbox = r4a.getbbox()
    fit_rgba_square(r4a, 192, fill_ratio=0.95, bottom_pad_ratio=0.03, ref_bbox=r4a_bbox).save(TOWERS_DIR / "artillery_4a.png", format="PNG", optimize=True)
    fit_rgba_square(make_open_base_artillery_4a(r4a), 192, fill_ratio=0.95, bottom_pad_ratio=0.03, ref_bbox=r4a_bbox).save(
        TOWERS_DIR / "artillery_4a_base.png", format="PNG", optimize=True
    )
    fit_rgba_square(r4b, 192, fill_ratio=0.95, bottom_pad_ratio=0.03).save(TOWERS_DIR / "artillery_4b.png", format="PNG", optimize=True)

    print("4/5 Updating manifest.json with all 17 new open-top bases, turrets & toppers...")
    m_path = ASSETS_DIR / "manifest.json"
    m = json.loads(m_path.read_text(encoding="utf-8"))
    sheets = m.pop("spritesheets")

    new_keys = {
        # 6 Open-top battle bases
        "tower.artillery_1_base": "/assets/towers/artillery_1_base.png",
        "tower.artillery_2_base": "/assets/towers/artillery_2_base.png",
        "tower.artillery_3_base": "/assets/towers/artillery_3_base.png",
        "tower.artillery_4a_base": "/assets/towers/artillery_4a_base.png",
        "tower.archer_4a_base": "/assets/towers/archer_4a_base.png",
        "tower.mage_3_base": "/assets/towers/mage_3_base.png",
        # 4 Hand-painted rotating turrets
        "turret.cannon_1": "/assets/turrets/cannon_1.png",
        "turret.cannon_2": "/assets/turrets/cannon_2.png",
        "turret.dragon_mortar": "/assets/turrets/dragon_mortar.png",
        "turret.ballista": "/assets/turrets/ballista.png",
        # 7 Hand-painted toppers (crystals, matching mini archers & rune seal)
        "topper.crystal_arcane": "/assets/turrets/crystal_arcane.png",
        "topper.crystal_frost": "/assets/turrets/crystal_frost.png",
        "topper.archer_idle": "/assets/turrets/archer_idle.png",
        "topper.archer_shoot": "/assets/turrets/archer_shoot.png",
        "topper.venom_archer_idle": "/assets/turrets/venom_archer_idle.png",
        "topper.venom_archer_shoot": "/assets/turrets/venom_archer_shoot.png",
        "topper.rune_seal": "/assets/turrets/rune_seal.png",
    }
    m.update(new_keys)
    m["spritesheets"] = sheets
    m_path.write_text(json.dumps(m, indent=2) + "\n", encoding="utf-8")

    # Update ASSETS_CREDITS.md to note towers_tier3.jpg & turrets_and_crystals.jpg
    cred_path = ASSETS_DIR / "ASSETS_CREDITS.md"
    cred_txt = cred_path.read_text(encoding="utf-8")
    if "turrets_and_crystals" not in cred_txt:
        cred_txt = cred_txt.replace(
            "`160x160` RGBA)",
            "`192x192` RGBA, including dedicated `towers_tier3.jpg` Tier-3 towers, 6 open-top battle bases, 6 rotating `turrets_and_crystals.jpg` turrets/crystals, 4 painterly mini medieval archers, and `topper.rune_seal`)",
        )
        cred_path.write_text(cred_txt, encoding="utf-8")

    print("5/5 Generating visual QA contact sheets...")
    scratch = Path(r"C:\Users\Nguyen thai tuan\.gemini\antigravity\brain\22d78420-dc12-4b09-a66b-cfd55985797c\scratch")
    if scratch.parent.exists():
        build_qa_sheets(scratch, m)

    print("Tower Overhaul complete!")


def build_qa_sheets(scratch: Path, m: dict):
    def checker(w: int, h: int, cell: int = 16) -> Image.Image:
        yy, xx = np.mgrid[0:h, 0:w]
        bg = np.where((((xx // cell) + (yy // cell)) % 2)[:, :, None] == 0, [52, 60, 74], [34, 40, 52]).astype(np.uint8)
        return Image.fromarray(bg, "RGB").convert("RGBA")

    # Sheet 1: All 21 full towers (192x192)
    t_keys = [k for k in m if k.startswith("tower.") and not k.endswith("_base")]
    cols, cw, ch = 7, 198, 214
    rows = math.ceil(len(t_keys) / cols)
    sh1 = checker(cols * cw, rows * ch)
    d1 = ImageDraw.Draw(sh1)
    for i, k in enumerate(t_keys):
        r, c = divmod(i, cols)
        im = Image.open(ASSETS_DIR / m[k].removeprefix("/assets/")).convert("RGBA")
        sh1.alpha_composite(im, (c * cw + 3, r * ch + 2))
        d1.text((c * cw + 6, r * ch + 196), k.removeprefix("tower."), fill=(246, 236, 198, 255))
    sh1.convert("RGB").save(scratch / "overhaul_21_towers.png")

    # Sheet 2: All 6 open-top bases + all 11 turrets/toppers over dark checkerboard!
    b_keys = [
        "tower.artillery_1_base", "tower.artillery_2_base", "tower.artillery_3_base",
        "tower.artillery_4a_base", "tower.archer_4a_base", "tower.mage_3_base",
        "turret.cannon_1", "turret.cannon_2", "turret.dragon_mortar", "turret.ballista",
        "topper.crystal_arcane", "topper.crystal_frost",
        "topper.archer_idle", "topper.archer_shoot", "topper.venom_archer_idle", "topper.venom_archer_shoot",
        "topper.rune_seal",
    ]
    cols2, cw2, ch2 = 6, 198, 214
    rows2 = math.ceil(len(b_keys) / cols2)
    sh2 = checker(cols2 * cw2, rows2 * ch2)
    d2 = ImageDraw.Draw(sh2)
    for i, k in enumerate(b_keys):
        r, c = divmod(i, cols2)
        im = Image.open(ASSETS_DIR / m[k].removeprefix("/assets/")).convert("RGBA")
        ox = c * cw2 + (cw2 - im.width) // 2
        oy = r * ch2 + (194 - im.height) // 2
        sh2.alpha_composite(im, (ox, oy))
        d2.text((c * cw2 + 6, r * ch2 + 196), k, fill=(246, 236, 198, 255))
    sh2.convert("RGB").save(scratch / "overhaul_bases_and_turrets.png")


if __name__ == "__main__":
    main()
