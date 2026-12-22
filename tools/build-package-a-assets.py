#!/usr/bin/env python3
"""
Kingdom Bastion TD — Package A Hand-Painted Art, Smooth-Spline Maps & Real Foley SFX Builder
Processes the 9 studio-grade hand-painted master sheets in `assets-packs/painted-art/`,
refines unit spritesheets with crisp dark ink outlines (replacing muddy outer blur glows),
and imports 16 real recorded Foley SFX from `assets-packs/opengameart/sfx/`.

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
PAINTED_DIR = ROOT_DIR / "assets-packs" / "painted-art"
OGA_DIR = ROOT_DIR / "assets-packs" / "opengameart"
SPRITES_PACK = OGA_DIR / "sprites"
SFX_PACK = OGA_DIR / "sfx"
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"

INK = (26, 20, 26, 255)


# =============================================================================
# 1. Border-Connected Flood-Fill Chroma Key + Matte De-Fringing
# =============================================================================

def extract_transparent_from_white(
    crop_rgb: Image.Image,
    dist_thresh: float = 48.0,
    sat_thresh: float = 30.0,
    catch_interior_pure_white: bool = False,
    interior_min_lum: float = 247.0,
    feather_px: float = 1.2,
) -> Image.Image:
    """
    Removes white background using border-connected flood-fill + anti-aliased edge
    de-fringing so white snow/marble roofs NEVER get punched out and dark maps NEVER show white halos.
    """
    arr = np.array(crop_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Euclidean distance from pure white (255, 255, 255) & chroma spread
    wdist = np.sqrt((255.0 - r) ** 2 + (255.0 - g) ** 2 + (255.0 - b) ** 2)
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    # Candidate near-white pixels
    cand = ((wdist < dist_thresh) & (sat < sat_thresh)).astype(np.uint8)

    # Connected components: keep ONLY regions touching the outer border (true background!)
    num_labels, labels = cv2.connectedComponents(cand, connectivity=4)
    border_labels = set(np.unique(labels[0, :]))
    border_labels.update(np.unique(labels[-1, :]))
    border_labels.update(np.unique(labels[:, 0]))
    border_labels.update(np.unique(labels[:, -1]))
    border_labels.discard(0)

    bg_mask = np.isin(labels, list(border_labels))

    # Optional: catch tiny pure-white lattice holes (e.g. wooden watchtower struts / portal gaps)
    # strictly avoiding cool-tinted snow or warm ivory marble
    if catch_interior_pure_white:
        pure_holes = (
            (r >= interior_min_lum)
            & (g >= interior_min_lum)
            & (b >= interior_min_lum)
            & (sat <= 6.0)
        )
        bg_mask = bg_mask | pure_holes

    # Smooth alpha transition on the 2px boundary adjacent to background
    bg_u8 = bg_mask.astype(np.uint8)
    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    k5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    near_bg_1 = (cv2.dilate(bg_u8, k3, iterations=1) > 0) & (~bg_mask)
    near_bg_2 = (cv2.dilate(bg_u8, k5, iterations=1) > 0) & (~bg_mask) & (~near_bg_1)

    alpha = np.where(bg_mask, 0.0, 1.0).astype(np.float32)

    # Soft matte alpha on 1-2px fringe pixels where white bleed occurred
    # If fringe pixel is bright & low-saturation, scale alpha proportionally to distance from white
    fringe_alpha_1 = np.clip((wdist - 14.0) / max(1.0, dist_thresh + 22.0), 0.0, 1.0)
    fringe_alpha_2 = np.clip((wdist - 8.0) / max(1.0, dist_thresh + 10.0), 0.0, 1.0)
    alpha = np.where(near_bg_1 & (sat < 42.0), np.minimum(alpha, fringe_alpha_1), alpha)
    alpha = np.where(near_bg_2 & (sat < 30.0) & (wdist < dist_thresh * 1.15), np.minimum(alpha, fringe_alpha_2), alpha)

    # Un-premultiply white matte color bleed on semi-transparent edge pixels!
    rgb_out = arr.copy()
    edge_semi = (alpha > 0.02) & (alpha < 0.98)
    safe_a = np.maximum(alpha, 0.22)
    for ch in range(3):
        unblended = (arr[:, :, ch] - (1.0 - alpha) * 255.0) / safe_a
        rgb_out[:, :, ch] = np.where(edge_semi, np.clip(unblended, 0.0, 255.0), arr[:, :, ch])

    # Tiny cleanup: remove isolated 1px speckles in background
    alpha_u8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    if feather_px > 0:
        # Subtle anti-aliased edge smoothing without bloating halo
        fg_bin = (alpha_u8 > 24).astype(np.uint8)
        num_fg, fg_labels, stats, _ = cv2.connectedComponentsWithStats(fg_bin, connectivity=8)
        for lbl in range(1, num_fg):
            if stats[lbl, cv2.CC_STAT_AREA] < 14:
                alpha_u8[fg_labels == lbl] = 0

    out = np.dstack([np.clip(rgb_out, 0, 255).astype(np.uint8), alpha_u8])
    return Image.fromarray(out, mode="RGBA")


def fit_rgba_square(
    sprite: Image.Image,
    out_size: int = 160,
    fill_ratio: float = 0.92,
    bottom_pad_ratio: float = 0.04,
) -> Image.Image:
    """Tight-crops sprite and bottom-anchors it cleanly inside out_size x out_size."""
    bbox = sprite.getbbox()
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


def split_grid(img: Image.Image, cols: int, rows: int, margin: int = 2) -> List[List[Image.Image]]:
    cw = img.width // cols
    ch = img.height // rows
    grid = []
    for r in range(rows):
        row_imgs = []
        for c in range(cols):
            x0 = c * cw + margin
            y0 = r * ch + margin
            x1 = (c + 1) * cw - margin
            y1 = (r + 1) * ch - margin
            row_imgs.append(img.crop((x0, y0, x1, y1)))
        grid.append(row_imgs)
    return grid


# =============================================================================
# 2. Title Splash, 21 Hand-Painted Towers, 3 Portraits & 2 Props
# =============================================================================

def make_tier3_variant(t2_raw: Image.Image, accent_rgb: Tuple[int, int, int]) -> Image.Image:
    """
    Creates an unmistakably upgraded Tier-3 version from the Tier-2 hand-painted tower:
    richer gilded contrast/warmth + crisp ornate golden Tier-III banner/crest finial + 7% grander scale!
    """
    # Subtle warmer gilded metallic sheen
    enh = ImageEnhance.Contrast(t2_raw).enhance(1.07)
    enh = ImageEnhance.Color(enh).enhance(1.14)
    enh = ImageEnhance.Brightness(enh).enhance(1.03)

    # Fit slightly taller (95% vs 87% for T2)
    base = fit_rgba_square(enh, out_size=160, fill_ratio=0.95, bottom_pad_ratio=0.03)
    arr = np.array(base)
    ys, xs = np.where(arr[:, :, 3] > 60)
    if len(ys) == 0:
        return base

    top_y = int(ys.min())
    cx = int(np.median(xs[ys <= top_y + 24]))

    # Add a crisp tiny gilded Tier-III pennant finial on top + subtle warm golden base aura rim
    d = ImageDraw.Draw(base)
    pole_top = max(3, top_y - 11)
    pole_bot = min(150, top_y + 8)
    # Tiny dark-outlined golden flagpole + royal pennant
    d.line([(cx, pole_top), (cx, pole_bot)], fill=(42, 30, 22, 255), width=3)
    d.line([(cx, pole_top), (cx, pole_bot)], fill=(238, 198, 86, 255), width=1)
    flag = [
        (cx + 1, pole_top + 1),
        (cx + 18, pole_top + 5),
        (cx + 13, pole_top + 9),
        (cx + 17, pole_top + 13),
        (cx + 1, pole_top + 14),
    ]
    d.polygon(flag, fill=accent_rgb + (255,), outline=INK)
    d.line([(cx + 3, pole_top + 7), (cx + 13, pole_top + 7)], fill=(252, 218, 108, 255), width=2)
    d.ellipse((cx - 3, pole_top - 3, cx + 3, pole_top + 3), fill=(252, 214, 92, 255), outline=INK, width=1)

    return base


def build_title_towers_portraits_props():
    ui_dir = ASSETS_DIR / "ui"
    towers_dir = ASSETS_DIR / "towers"
    portraits_dir = ASSETS_DIR / "portraits"
    props_dir = ASSETS_DIR / "props"
    for d in (ui_dir, towers_dir, portraits_dir, props_dir):
        d.mkdir(parents=True, exist_ok=True)

    # 1. Title Splash Art (1280x720 crisp full-RGB Lanczos PNG so glowing blue crystal towers stay vivid!)
    title_src = Image.open(PAINTED_DIR / "title_bg.jpg").convert("RGB")
    title_1280 = title_src.resize((1280, 720), Image.Resampling.LANCZOS)
    title_1280.save(ui_dir / "title_bg.png", format="PNG", optimize=True)

    # 2. Portraits & Build Slot (from portraits_and_slot.jpg 2x2)
    ps_grid = split_grid(Image.open(PAINTED_DIR / "portraits_and_slot.jpg").convert("RGB"), 2, 2, margin=4)
    for img_quad, name in [
        (ps_grid[0][0], "sir_roland.png"),
        (ps_grid[0][1], "lyra.png"),
        (ps_grid[1][0], "boss_warlord.png"),
    ]:
        p256 = img_quad.resize((256, 256), Image.Resampling.LANCZOS)
        p256.save(portraits_dir / name, format="PNG", optimize=True)

    slot_rgba = extract_transparent_from_white(ps_grid[1][1], dist_thresh=44, sat_thresh=28)
    fit_rgba_square(slot_rgba, out_size=160, fill_ratio=0.90, bottom_pad_ratio=0.08).save(
        towers_dir / "slot.png", format="PNG", optimize=True
    )

    # 3. All 20 Hand-Painted Towers (4 lines x T1, T2, T3, T4A, T4B -> 160x160 RGBA)
    tower_sheets = [
        ("archer",    "towers_archer.jpg",    (204, 48, 44),  True,  False),
        ("barracks",  "towers_barracks.jpg",  (44, 114, 206), False, False),
        ("mage",      "towers_mage.jpg",      (152, 74, 224), False, True),
        ("artillery", "towers_artillery.jpg", (214, 102, 34), False, False),
    ]
    for line, fname, t3_accent, t1_lattice, t4b_snow in tower_sheets:
        grid = split_grid(Image.open(PAINTED_DIR / fname).convert("RGB"), 2, 2, margin=4)
        t1_rgba = extract_transparent_from_white(grid[0][0], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=t1_lattice)
        t2_rgba = extract_transparent_from_white(grid[0][1], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=(line == "archer"))
        t4a_rgba = extract_transparent_from_white(grid[1][0], dist_thresh=44, sat_thresh=26)
        t4b_rgba = extract_transparent_from_white(
            grid[1][1],
            dist_thresh=38 if t4b_snow else 46,
            sat_thresh=22 if t4b_snow else 28,
            catch_interior_pure_white=(line == "archer"),
        )

        fit_rgba_square(t1_rgba, 160, fill_ratio=0.84, bottom_pad_ratio=0.05).save(towers_dir / f"{line}_1.png", format="PNG", optimize=True)
        fit_rgba_square(t2_rgba, 160, fill_ratio=0.88, bottom_pad_ratio=0.04).save(towers_dir / f"{line}_2.png", format="PNG", optimize=True)
        make_tier3_variant(t2_rgba, t3_accent).save(towers_dir / f"{line}_3.png", format="PNG", optimize=True)
        fit_rgba_square(t4a_rgba, 160, fill_ratio=0.95, bottom_pad_ratio=0.03).save(towers_dir / f"{line}_4a.png", format="PNG", optimize=True)
        fit_rgba_square(t4b_rgba, 160, fill_ratio=0.95, bottom_pad_ratio=0.03).save(towers_dir / f"{line}_4b.png", format="PNG", optimize=True)

    # 4. Extract Environment Props (3x2 grid in env_props.jpg)
    ep_grid = split_grid(Image.open(PAINTED_DIR / "env_props.jpg").convert("RGB"), 3, 2, margin=4)
    props_extracted = {
        "oak_pine":     extract_transparent_from_white(ep_grid[0][0], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=True),
        "snow_pines":   extract_transparent_from_white(ep_grid[0][1], dist_thresh=34, sat_thresh=20, catch_interior_pure_white=False),
        "swamp_willow": extract_transparent_from_white(ep_grid[0][2], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=True),
        "lava_rock":    extract_transparent_from_white(ep_grid[1][0], dist_thresh=48, sat_thresh=30),
        "bastion_gate": extract_transparent_from_white(ep_grid[1][1], dist_thresh=46, sat_thresh=28, catch_interior_pure_white=True),
        "spawn_portal": extract_transparent_from_white(ep_grid[1][2], dist_thresh=42, sat_thresh=26),
    }

    # Export bastion_gate & spawn_portal as crisp 224x224 RGBA game props for BattleScene
    fit_rgba_square(props_extracted["bastion_gate"], 224, fill_ratio=0.94, bottom_pad_ratio=0.04).save(
        props_dir / "bastion_gate.png", format="PNG", optimize=True
    )
    fit_rgba_square(props_extracted["spawn_portal"], 192, fill_ratio=0.94, bottom_pad_ratio=0.04).save(
        props_dir / "spawn_portal.png", format="PNG", optimize=True
    )

    return props_extracted


# =============================================================================
# 3. Smooth Quadratic-Bezier Spline Maps with Hand-Painted Grounds, Roads & Props
# =============================================================================

DEFAULT_PATH_CORNER_RADIUS = 42.0
DEFAULT_PATH_CORNER_CLAMP_RATIO = 0.42
DEFAULT_PATH_SEGMENTS_PER_CORNER = 8


def sample_smooth_path(
    waypoints: Sequence[Tuple[float, float]],
    corner_radius: float = DEFAULT_PATH_CORNER_RADIUS,
    segments_per_corner: int = DEFAULT_PATH_SEGMENTS_PER_CORNER,
) -> List[Tuple[float, float]]:
    """
    Exact Python implementation matching packages/shared/src/formulas/path.ts `sampleSmoothPath`:
    Clamped quadratic Bezier corner-rounding preserving exact endpoints with zero overshoot.
    """
    n = len(waypoints)
    if n <= 2 or corner_radius <= 0 or segments_per_corner < 1:
        return list(waypoints)

    out: List[Tuple[float, float]] = [waypoints[0]]
    for i in range(1, n - 1):
        p_prev = waypoints[i - 1]
        p = waypoints[i]
        p_next = waypoints[i + 1]

        v1x, v1y = p_prev[0] - p[0], p_prev[1] - p[1]
        v2x, v2y = p_next[0] - p[0], p_next[1] - p[1]
        len1 = math.hypot(v1x, v1y)
        len2 = math.hypot(v2x, v2y)
        if len1 < 1e-6 or len2 < 1e-6:
            out.append(p)
            continue

        u1x, u1y = v1x / len1, v1y / len1
        u2x, u2y = v2x / len2, v2y / len2
        # Check collinearity (cross product ~ 0)
        if abs(u1x * u2y - u1y * u2x) < 1e-4:
            out.append(p)
            continue

        r = min(corner_radius, DEFAULT_PATH_CORNER_CLAMP_RATIO * min(len1, len2))
        ax, ay = p[0] + u1x * r, p[1] + u1y * r
        bx, by = p[0] + u2x * r, p[1] + u2y * r

        for k in range(segments_per_corner + 1):
            t = k / float(segments_per_corner)
            mt = 1.0 - t
            qx = mt * mt * ax + 2.0 * mt * t * p[0] + t * t * bx
            qy = mt * mt * ay + 2.0 * mt * t * p[1] + t * t * by
            if math.hypot(qx - out[-1][0], qy - out[-1][1]) > 0.25:
                out.append((qx, qy))

    if math.hypot(waypoints[-1][0] - out[-1][0], waypoints[-1][1] - out[-1][1]) > 0.01:
        out.append(waypoints[-1])
    else:
        out[-1] = waypoints[-1]
    return out


def parse_shared_map_layout(map_id: str) -> dict:
    maps_dir = ROOT_DIR / "packages" / "shared" / "src" / "data" / "maps"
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
    raise RuntimeError(f"Could not find map layout for {map_id}")


def point_to_polylines_dist(px: float, py: float, polylines: List[List[Tuple[float, float]]]) -> float:
    best = 1e9
    for poly in polylines:
        for i in range(len(poly) - 1):
            x1, y1 = poly[i]
            x2, y2 = poly[i + 1]
            dx, dy = x2 - x1, y2 - y1
            l2 = dx * dx + dy * dy
            t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
            d = math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
            if d < best:
                best = d
    return best


def mirror_tile(tile: Image.Image, out_w: int, out_h: int, tile_size: int = 440) -> Image.Image:
    """Seamlessly mirror-tiles a painterly ground/road patch to out_w x out_h with zero seams."""
    t = tile.resize((tile_size, tile_size), Image.Resampling.LANCZOS).convert("RGB")
    tx = ImageOps.mirror(t)
    ty = ImageOps.flip(t)
    txy = ImageOps.flip(tx)
    mega = Image.new("RGB", (tile_size * 2, tile_size * 2))
    mega.paste(t, (0, 0))
    mega.paste(tx, (tile_size, 0))
    mega.paste(ty, (0, tile_size))
    mega.paste(txy, (tile_size, tile_size))

    canvas = Image.new("RGB", (out_w, out_h))
    mw, mh = mega.size
    for y in range(0, out_h, mh):
        for x in range(0, out_w, mw):
            canvas.paste(mega, (x, y))
    return canvas


def fbm_noise(h: int, w: int, seed: int = 42, octaves: Tuple[int, ...] = (14, 36, 90)) -> np.ndarray:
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


def draw_prop_with_shadow(
    canvas: Image.Image,
    prop: Image.Image,
    cx: float,
    bottom_y: float,
    target_h: float,
    flip_x: bool = False,
    shadow_alpha: int = 86,
):
    bbox = prop.getbbox()
    if bbox:
        prop = prop.crop(bbox)
    if flip_x:
        prop = ImageOps.mirror(prop)
    scale = target_h / max(1, prop.height)
    nw = max(4, int(round(prop.width * scale)))
    nh = max(4, int(round(prop.height * scale)))
    sp = prop.resize((nw, nh), Image.Resampling.LANCZOS)

    # Soft elliptical contact shadow under tree/rock base
    sh_w = int(nw * 0.86)
    sh_h = max(10, int(nh * 0.24))
    sh_pad = 14
    sh = Image.new("RGBA", (sh_w + sh_pad * 2, sh_h + sh_pad * 2), (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse((sh_pad, sh_pad, sh_pad + sh_w, sh_pad + sh_h), fill=(16, 12, 22, shadow_alpha))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=5))
    canvas.alpha_composite(sh, (int(round(cx - sh.width / 2)), int(round(bottom_y - sh_h * 0.65 - sh_pad))))

    ox = int(round(cx - nw / 2.0))
    oy = int(round(bottom_y - nh))
    canvas.alpha_composite(sp, (ox, oy))


def draw_rotated_bridge(img: Image.Image, cx: float, cy: float, ang_rad: float, length: float = 96, width: float = 64):
    bw, bh = int(length + 32), int(width + 32)
    patch = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    pd = ImageDraw.Draw(patch)
    x0, y0, x1, y1 = 16, 16, bw - 16, bh - 16
    pd.rectangle((x0 + 4, y0 + 6, x1 + 4, y1 + 8), fill=(16, 20, 20, 120))
    n = max(6, int(length / 13))
    pw = length / n
    for i in range(n):
        px0 = x0 + i * pw
        tone = 0.90 + 0.14 * ((i % 3) - 1)
        pd.rectangle(
            (px0, y0, px0 + pw - 2, y1),
            fill=(int(134 * tone), int(92 * tone), int(56 * tone), 255),
            outline=INK,
            width=2,
        )
    for ry in (y0 + 2, y1 - 8):
        pd.rectangle((x0 - 4, ry, x1 + 4, ry + 6), fill=(88, 58, 36, 255), outline=INK, width=2)
        for px in (x0, (x0 + x1) * 0.5, x1):
            pd.ellipse((px - 6, ry - 3, px + 6, ry + 9), fill=(154, 108, 62, 255), outline=INK, width=2)
    rot = patch.rotate(-math.degrees(ang_rad), resample=Image.Resampling.BICUBIC, expand=True)
    img.alpha_composite(rot, (int(round(cx - rot.width / 2.0)), int(round(cy - rot.height / 2.0))))


def build_painted_spline_maps(props: Dict[str, Image.Image]):
    maps_dir = ASSETS_DIR / "maps"
    maps_dir.mkdir(parents=True, exist_ok=True)
    W, H = 1280, 720

    bt_grid = split_grid(Image.open(PAINTED_DIR / "biome_terrains.jpg").convert("RGB"), 2, 2, margin=6)
    cr_grid = split_grid(Image.open(PAINTED_DIR / "citadel_and_roads.jpg").convert("RGB"), 2, 2, margin=6)

    grounds = {
        "map_01": bt_grid[0][0],  # Emerald Valley meadow
        "map_02": bt_grid[0][1],  # Misty Marsh swamp
        "map_03": bt_grid[1][0],  # Frostpeak Pass snow
        "map_04": bt_grid[1][1],  # Ashen Caldera volcanic basalt/lava
        "map_05": cr_grid[0][0],  # Obsidian Bastion dark stone
        "endless": cr_grid[0][1], # Eternal Siege warm royal limestone
    }
    warm_road_tile = cr_grid[1][0]
    dark_road_tile = cr_grid[1][1]

    map_cfgs = {
        "map_01":  {"seed": 101, "road": warm_road_tile, "prop": "oak_pine",     "rim": (78, 62, 38),  "count": 28, "scale": (78, 122), "tint": None},
        "map_02":  {"seed": 202, "road": warm_road_tile, "prop": "swamp_willow", "rim": (42, 48, 34),  "count": 24, "scale": (82, 126), "tint": (0.88, 0.94, 0.86)},
        "map_03":  {"seed": 303, "road": dark_road_tile, "prop": "snow_pines",   "rim": (112, 134, 156),"count": 26, "scale": (78, 124), "tint": (0.94, 0.97, 1.03)},
        "map_04":  {"seed": 404, "road": dark_road_tile, "prop": "lava_rock",    "rim": (48, 28, 24),  "count": 22, "scale": (70, 112), "tint": (1.02, 0.90, 0.84)},
        "map_05":  {"seed": 505, "road": dark_road_tile, "prop": "lava_rock",    "rim": (34, 32, 46),  "count": 14, "scale": (64, 96),  "tint": (0.86, 0.86, 0.98)},
        "endless": {"seed": 606, "road": warm_road_tile, "prop": "oak_pine",     "rim": (96, 82, 56),  "count": 20, "scale": (76, 114), "tint": (1.02, 1.00, 0.95)},
    }

    for mid, cfg in map_cfgs.items():
        layout = parse_shared_map_layout(mid)
        smooth_paths = [sample_smooth_path(p) for p in layout["paths"]]
        slots = layout["slots"]

        # 1. Seamless hand-painted ground
        tile_sz = 460 if mid in ("map_01", "map_02", "map_03") else 420
        ground_img = mirror_tile(grounds[mid], W, H, tile_size=tile_sz)
        ground_arr = np.array(ground_img, dtype=np.float32)

        # Gentle painterly macro tonal variation so mirrored tiles feel 100% organic
        macro = fbm_noise(H, W, seed=cfg["seed"], octaves=(48, 120, 260))
        ground_arr *= (0.91 + 0.17 * macro)[:, :, None]

        # 2. Seamless hand-painted road texture composited along smooth spline!
        road_tex = mirror_tile(cfg["road"], W, H, tile_size=260)
        road_arr = np.array(road_tex, dtype=np.float32)
        if cfg["tint"] is not None:
            rt = np.array(cfg["tint"], dtype=np.float32)
            road_arr *= rt[None, None, :]

        # Render exact smooth spline distance field (MUST use binary LINE_8 so 255-mask == 0 along entire road!)
        spline_mask = np.zeros((H, W), dtype=np.uint8)
        for sp in smooth_paths:
            pts_np = np.array(sp, dtype=np.int32).reshape((-1, 1, 2))
            cv2.polylines(spline_mask, [pts_np], isClosed=False, color=255, thickness=3, lineType=cv2.LINE_8)
        dist_field = cv2.distanceTransform(np.where(spline_mask > 0, 0, 255).astype(np.uint8), cv2.DIST_L2, 5)

        # Subtle organic wobble along road rim so grass/snow/stone overlaps naturally
        wobble = (fbm_noise(H, W, seed=cfg["seed"] + 77, octaves=(10, 26)) - 0.5) * 6.5
        eff_dist = dist_field + wobble

        road_half_w = 29.0  # ~58px wide road matching gameplay nicely
        road_alpha = np.clip((road_half_w + 2.5 - eff_dist) / 6.5, 0.0, 1.0)
        # Soft outer AO / earthen rim shadow along road edge (29..41px)
        rim_band = np.clip(1.0 - np.abs(eff_dist - (road_half_w + 3.0)) / 9.5, 0.0, 1.0) * (1.0 - road_alpha * 0.72)

        rim_col = np.array(cfg["rim"], dtype=np.float32)
        comp = ground_arr * (1.0 - rim_band[:, :, None] * 0.42) + rim_col * (rim_band[:, :, None] * 0.16)
        # Subtle inner highlight down road center
        center_hi = np.clip(1.0 - dist_field / 18.0, 0.0, 1.0) * 0.08
        road_lit = np.clip(road_arr * (1.0 + center_hi[:, :, None]), 0, 255)
        comp = comp * (1.0 - road_alpha[:, :, None]) + road_lit * road_alpha[:, :, None]

        # Subtle atmospheric vignette
        yy, xx = np.mgrid[0:H, 0:W]
        vx, vy = (xx - W * 0.5) / (W * 0.54), (yy - H * 0.5) / (H * 0.56)
        vig = np.clip(1.0 - 0.24 * (vx * vx + vy * vy), 0.70, 1.0)
        comp = np.clip(comp * vig[:, :, None], 0, 255).astype(np.uint8)

        img = Image.fromarray(comp, mode="RGB").convert("RGBA")

        # 3. Misty Marsh wooden bridges aligned to smooth path segments
        if mid == "map_02":
            for sp in smooth_paths:
                # Place bridge cleanly near mid-left crossing
                for i in range(len(sp) - 1):
                    mx = (sp[i][0] + sp[i + 1][0]) * 0.5
                    my = (sp[i][1] + sp[i + 1][1]) * 0.5
                    if 360 < mx < 510:
                        ang = math.atan2(sp[i + 1][1] - sp[i][1], sp[i + 1][0] - sp[i][0])
                        draw_rotated_bridge(img, mx, my, ang, length=88, width=62)
                        break

        # 4. Scatter real hand-painted environmental props (keeping >= 60px from smooth roads & build slots!)
        rng = random.Random(cfg["seed"] * 31)
        prop_sprite = props[cfg["prop"]]
        # For Obsidian Bastion, cool-desaturate lava rock into dark slate monoliths
        if mid == "map_05":
            arr_p = np.array(prop_sprite, dtype=np.float32)
            gray = 0.3 * arr_p[:, :, 0] + 0.5 * arr_p[:, :, 1] + 0.2 * arr_p[:, :, 2]
            arr_p[:, :, 0] = np.clip(arr_p[:, :, 0] * 0.42 + gray * 0.50, 0, 255)
            arr_p[:, :, 1] = np.clip(arr_p[:, :, 1] * 0.44 + gray * 0.50, 0, 255)
            arr_p[:, :, 2] = np.clip(arr_p[:, :, 2] * 0.55 + gray * 0.55, 0, 255)
            prop_sprite = Image.fromarray(arr_p.astype(np.uint8), "RGBA")

        placed: List[Tuple[float, float, float, bool]] = []
        candidates = [(rng.uniform(36, W - 115), rng.uniform(54, H - 18)) for _ in range(480)]
        for px, py in candidates:
            if len(placed) >= cfg["count"]:
                break
            # Strict clearance around smooth curved roads and build slots!
            if point_to_polylines_dist(px, py - 18, smooth_paths) < 76:
                continue
            if point_to_polylines_dist(px, py, smooth_paths) < 70:
                continue
            if any(math.hypot(px - sx, py - sy) < 74 for sx, sy in slots):
                continue
            if any(math.hypot(px - sx, (py - 22) - sy) < 68 for sx, sy in slots):
                continue
            if any(math.hypot(px - ox, py - oy) < (orad * 0.42 + 34) for ox, oy, orad, _ in placed):
                continue
            # Prefer framing outer areas & natural groves
            near_edge = px < 220 or px > W - 240 or py < 145 or py > H - 140
            if not near_edge and rng.random() > 0.34:
                continue

            th = rng.uniform(cfg["scale"][0], cfg["scale"][1])
            placed.append((px, py, th, rng.random() < 0.5))

        # Y-sort selected props back-to-front so top & bottom edges are evenly framed!
        placed.sort(key=lambda item: item[1])
        for px, py, th, fx in placed:
            draw_prop_with_shadow(img, prop_sprite, px, py, th, flip_x=fx)

        # 5. Subtle misty glow for Misty Marsh
        if mid == "map_02":
            mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            md = ImageDraw.Draw(mist)
            for mx, my, mr in [(220, 150, 190), (960, 560, 210), (640, 110, 175)]:
                md.ellipse((mx - mr, my - mr * 0.45, mx + mr, my + mr * 0.45), fill=(186, 224, 210, 32))
            img.alpha_composite(mist.filter(ImageFilter.GaussianBlur(38)))

        # Note: BattleScene renders interactive prop.bastion_gate (with animated pier torches)
        # and prop.spawn_portal dynamically at path exits/entrances so we keep the road clean!
        img.convert("RGB").quantize(
            colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG
        ).save(maps_dir / f"{mid}.png", format="PNG", optimize=True)


# =============================================================================
# 4. Crisp Dark-Ink Outlined Unit Spritesheets (Zero Muddy Blur Halo!)
# =============================================================================

def add_crisp_ink_outline_per_cell(sheet: Image.Image, fw: int, fh: int, thickness: int = 1) -> Image.Image:
    """Adds a clean crisp 1-2px dark ink silhouette stroke around each non-empty sprite frame."""
    cols = sheet.width // fw
    rows = sheet.height // fh
    out = Image.new("RGBA", sheet.size, (0, 0, 0, 0))
    k = thickness * 2 + 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))

    for r in range(rows):
        for c in range(cols):
            cell = sheet.crop((c * fw, r * fh, (c + 1) * fw, (r + 1) * fh))
            arr = np.array(cell, dtype=np.uint8)
            alpha = arr[:, :, 3]
            if alpha.max() < 20:
                continue
            # Clean semi-transparent blur fringe before applying crisp ink stroke
            solid = (alpha >= 110).astype(np.uint8) * 255
            dil = cv2.dilate(solid, kernel, iterations=1)
            stroke = np.zeros_like(arr)
            stroke[:, :, 0] = INK[0]
            stroke[:, :, 1] = INK[1]
            stroke[:, :, 2] = INK[2]
            stroke[:, :, 3] = np.clip(dil.astype(np.float32) * 0.92, 0, 255).astype(np.uint8)
            # Clean cell alpha (strip old muddy low-alpha outer glow!)
            clean_arr = arr.copy()
            clean_arr[:, :, 3] = np.where(alpha < 110, 0, alpha)
            comp = Image.alpha_composite(Image.fromarray(stroke, "RGBA"), Image.fromarray(clean_arr, "RGBA"))
            out.paste(comp, (c * fw, r * fh))
    return out


def upgrade_unit_sheets_with_crisp_ink():
    """Re-processes all 17 unit spritesheets in apps/client/public/assets/sheets/ to replace soft blur halos with crisp dark ink outlines."""
    m = json.loads((ASSETS_DIR / "manifest.json").read_text(encoding="utf-8"))
    sheets_meta = m.get("spritesheets", {})
    units_dir = ASSETS_DIR / "units"

    for key, spec in sheets_meta.items():
        if key == "vfx.explosion_sheet":
            continue
        sheet_path = ASSETS_DIR / spec["url"].removeprefix("/assets/")
        if not sheet_path.exists():
            continue
        fw, fh = int(spec["frameWidth"]), int(spec["frameHeight"])
        im = Image.open(sheet_path).convert("RGBA")

        # Keep spectral slight translucency for wraith, crisp opaque ink outline for all others
        thick = 2 if fw >= 96 else 1
        if key == "enemy.wraith":
            # Strip old wide halo gently while keeping spectral cyan body crisp
            arr = np.array(im)
            arr[:, :, 3] = np.where(arr[:, :, 3] < 95, 0, arr[:, :, 3])
            im = Image.fromarray(arr, "RGBA")
            outlined = add_crisp_ink_outline_per_cell(im, fw, fh, thickness=1)
        else:
            outlined = add_crisp_ink_outline_per_cell(im, fw, fh, thickness=thick)

        # Re-add subtle tight ground shadow beneath each frame
        cols, rows = outlined.width // fw, outlined.height // fh
        is_flying = key in ("enemy.harpy", "enemy.wyvern")
        final = Image.new("RGBA", outlined.size, (0, 0, 0, 0))
        for r in range(rows):
            for c in range(cols):
                cell = outlined.crop((c * fw, r * fh, (c + 1) * fw, (r + 1) * fh))
                arr = np.array(cell)
                if arr[:, :, 3].max() < 20:
                    continue
                ys = np.where(arr[:, :, 3] > 20)[0]
                sh = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
                sd = ImageDraw.Draw(sh)
                if is_flying:
                    sd.ellipse((fw * 0.26, fh * 0.82, fw * 0.74, fh * 0.96), fill=(12, 10, 18, 64))
                else:
                    bot = min(fh - 2, int(ys.max()) + 1)
                    sd.ellipse((fw * 0.24, bot - fh * 0.12, fw * 0.76, min(fh - 1, bot + fh * 0.03)), fill=(14, 10, 18, 76))
                sh = sh.filter(ImageFilter.GaussianBlur(radius=1))
                final.paste(Image.alpha_composite(sh, cell), (c * fw, r * fh))

        final.save(sheet_path, format="PNG", optimize=True)

        # Also refresh single-frame unit preview PNG so React UI stays 100% consistent
        unit_rel = m.get(key)
        if isinstance(unit_rel, str):
            u_path = ASSETS_DIR / unit_rel.removeprefix("/assets/")
            p_size = 160 if key == "enemy.boss_warlord" else 96
            first_idx = spec["anims"].get("idle", {}).get("start", 0)
            fr, fc = divmod(first_idx, cols)
            frame0 = final.crop((fc * fw, fr * fh, (fc + 1) * fw, (fr + 1) * fh))
            bbox = frame0.getbbox()
            if bbox:
                frame0 = frame0.crop(bbox)
            scale = min((p_size * 0.86) / max(1, frame0.width), (p_size * 0.86) / max(1, frame0.height))
            nw, nh = max(1, int(round(frame0.width * scale))), max(1, int(round(frame0.height * scale)))
            res = frame0.resize((nw, nh), Image.Resampling.NEAREST if fw <= 80 else Image.Resampling.LANCZOS)
            p_img = Image.new("RGBA", (p_size, p_size), (0, 0, 0, 0))
            p_img.alpha_composite(res, ((p_size - nw) // 2, (p_size - nh) // 2))
            p_img.save(u_path, format="PNG", optimize=True)


# =============================================================================
# 5. Import 16 Real Recorded Foley SFX (Replacing Synthetic WAV SFX)
# =============================================================================

FOLEY_SFX_MAP: Dict[str, Tuple[str, Path]] = {
    "sfx.arrow":          ("sfx_arrow.ogg",          SFX_PACK / "bow-arrow" / "shoot.ogg"),
    "sfx.cannon":         ("sfx_cannon.ogg",         SFX_PACK / "explosions" / "exp.mp3.ogg"),
    "sfx.sword":          ("sfx_sword.ogg",          SFX_PACK / "50-rpg-sfx" / "extracted" / "OGG" / "knifeSlice.ogg"),
    "sfx.magic":          ("sfx_magic.mp3",          SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Spell_01.mp3"),
    "sfx.lightning":      ("sfx_lightning.ogg",      SFX_PACK / "spell-sounds" / "extracted" / "zap2e.ogg"),
    "sfx.build":          ("sfx_build.ogg",          SFX_PACK / "50-rpg-sfx" / "extracted" / "OGG" / "chop.ogg"),
    "sfx.upgrade":        ("sfx_upgrade.mp3",        SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Jingle_Achievement_00.mp3"),
    "sfx.sell":           ("sfx_sell.ogg",           SFX_PACK / "50-rpg-sfx" / "extracted" / "OGG" / "handleCoins.ogg"),
    "sfx.enemy_die":      ("sfx_enemy_die.mp3",      SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Goblin_01.mp3"),
    "sfx.wave_start":     ("sfx_wave_start.mp3",     SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Dragon_Growl_00.mp3"),
    "sfx.life_lost":      ("sfx_life_lost.mp3",      SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Trap_01.mp3"),
    "sfx.meteor":         ("sfx_meteor.mp3",         SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Spell_04.mp3"),
    "sfx.reinforcements": ("sfx_reinforcements.wav", SFX_PACK / "rpg-sound-pack" / "extracted" / "RPG Sound Pack" / "battle" / "sword-unsheathe2.wav"),
    "sfx.ui_click":       ("sfx_ui_click.mp3",       SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Menu_Select_00.mp3"),
    "sfx.crit":           ("sfx_crit.ogg",           SFX_PACK / "50-rpg-sfx" / "extracted" / "OGG" / "knifeSlice2.ogg"),
    "sfx.coin_collect":   ("sfx_coin_collect.mp3",   SFX_PACK / "fantasy-sfx-library" / "extracted" / "Fantasy Sound Library" / "Mp3" / "Pickup_Gold_00.mp3"),
}


def import_real_foley_sfx():
    audio_dir = ASSETS_DIR / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)

    # Remove old synthetic sfx_*.wav so only real Foley recordings ship in APK
    for old_sfx in audio_dir.glob("sfx_*.*"):
        old_sfx.unlink()

    audio_manifest: Dict[str, str] = {
        "bgm.menu": "/assets/audio/bgm_menu.ogg",
        "bgm.battle": "/assets/audio/bgm_battle.ogg",
        "bgm.boss": "/assets/audio/bgm_boss.ogg",
        "bgm.victory": "/assets/audio/bgm_victory.ogg",
        "bgm.defeat": "/assets/audio/bgm_defeat.ogg",
    }
    for k, rel in audio_manifest.items():
        fp = ASSETS_DIR / rel.removeprefix("/assets/")
        assert fp.exists() and fp.stat().st_size > 1000, f"Missing BGM {fp}"

    for key, (dst_name, src_path) in FOLEY_SFX_MAP.items():
        assert src_path.exists(), f"Missing Foley SFX source: {src_path}"
        shutil.copy2(src_path, audio_dir / dst_name)
        audio_manifest[key] = f"/assets/audio/{dst_name}"

    (ASSETS_DIR / "audio-manifest.json").write_text(
        json.dumps(audio_manifest, indent=2) + "\n", encoding="utf-8"
    )


# =============================================================================
# 6. Update manifest.json & ASSETS_CREDITS.md
# =============================================================================

def update_manifest_and_credits():
    m_path = ASSETS_DIR / "manifest.json"
    m = json.loads(m_path.read_text(encoding="utf-8"))
    sheets = m.pop("spritesheets")

    # Add Package A new props & high-res portraits
    m["prop.bastion_gate"] = "/assets/props/bastion_gate.png"
    m["prop.spawn_portal"] = "/assets/props/spawn_portal.png"
    m["portrait.sir_roland"] = "/assets/portraits/sir_roland.png"
    m["portrait.lyra"] = "/assets/portraits/lyra.png"
    m["portrait.boss_warlord"] = "/assets/portraits/boss_warlord.png"

    m["spritesheets"] = sheets
    m_path.write_text(json.dumps(m, indent=2) + "\n", encoding="utf-8")

    credits = """# Kingdom Bastion TD — Assets Credits & Licenses

All visual and audio assets in **Kingdom Bastion TD** are either original project hand-painted artwork (CC0 1.0) or verified open-license community packs (**CC0 1.0**, **CC-BY 3.0**, **CC-BY-SA 3.0**), processed cleanly into `apps/client/public/assets/` via `tools/build-package-a-assets.py` and `tools/import-downloaded-assets.py`.

---

## 1. Hand-Painted Fantasy Key Art, Towers, Biome Maps, Props & Portraits
- **Original Kingdom Bastion TD Hand-Painted Master Sheets** (`assets-packs/painted-art/`):
  - `ui.title_bg` (`1280x720` sunset bastion splash art)
  - All 21 tower sprites (`tower.slot`, `tower.archer_1..4b`, `tower.barracks_1..4b`, `tower.mage_1..4b`, `tower.artillery_1..4b`, `160x160` RGBA)
  - All 6 smooth-spline biome maps (`map.map_01`..`map.endless`, `1280x720`) composited from hand-painted biome grounds, wagon/basalt roads, trees, snow pines, swamp willows, volcanic rocks, and gatehouse
  - High-resolution portraits (`portrait.sir_roland`, `portrait.lyra`, `portrait.boss_warlord`, `256x256`) and battlefield props (`prop.bastion_gate`, `prop.spawn_portal`)
  - Projectiles (`proj.*`) and UI icons (`icon.*`)
  - **License**: Original project assets — **CC0 1.0 Universal (Public Domain)**

## 2. Animated Character, Hero, Ally & Enemy Spritesheets (`apps/client/public/assets/sheets/`)
- **Calciumtrice Animated Fantasy Spritesheets** (enhanced with crisp dark ink outlines)
  - **Author**: Calciumtrice (OpenGameArt)
  - **License**: **CC-BY 3.0** (https://creativecommons.org/licenses/by/3.0/)
  - **Sources**:
    - *Animated Warrior* — https://opengameart.org/content/animated-warrior (`hero.sir_roland`, `ally.soldier`)
    - *Animated Ranger* — https://opengameart.org/content/animated-ranger (`hero.lyra`, `ally.militia`)
    - *Animated Cleric* — https://opengameart.org/content/animated-cleric (`ally.paladin`, `enemy.necromancer`)
    - *Animated Rogue* — https://opengameart.org/content/animated-rogue (`ally.assassin`, `enemy.goblin`)
    - *Animated Wizard* — https://opengameart.org/content/animated-wizard (`enemy.dark_acolyte`, `enemy.shaman`)
    - *Animated Skeleton* — https://opengameart.org/content/animated-skeleton (`enemy.wraith`)
    - *Animated Minotaur* — https://opengameart.org/content/animated-minotaur (`enemy.orc_knight`, `enemy.boss_warlord`)
    - *Animated Statue* — https://opengameart.org/content/animated-statue (`enemy.golem`)
- **Flying Dragon Rework (`enemy.wyvern`)**: ZaPaper & Jordan Irwin (AntumDeluge) — https://opengameart.org/content/flying-dragon-rework (**CC-BY 3.0**)
- **Animated Bat Sprite (`enemy.harpy`)**: Bagzie / OpenGameArt — https://opengameart.org/content/bat-sprite (**CC0 / CC-BY 3.0**)
- **Dungeon Crawl 32x32 Tiles (`enemy.wolf` warg base)**: Dungeon Crawl Stone Soup / RLTiles — https://opengameart.org/content/dungeon-crawl-32x32-tiles-supplemental (**CC0 1.0**)
- **Explosion Animation Sheet (`vfx.explosion_sheet`, 64 frames)**: StumpyStrust (`boom3.png`) — https://opengameart.org/content/explosion-sheet (**CC0 1.0**)

## 3. Orchestral Medieval Fantasy Background Music (`.ogg`)
- **`bgm.menu`** ("Medieval: The Old Tower Inn") — RandomMind — https://opengameart.org/content/medieval-the-old-tower-inn (**CC0 1.0**)
- **`bgm.battle`** ("Battle Theme A") — cynicmusic (`pixelsphere.org`) — https://opengameart.org/content/battle-theme-a (**CC0 1.0**)
- **`bgm.boss`** ("Epic Boss Battle") — Juhani Junkala — https://opengameart.org/content/boss-battle-music (**CC0 1.0**)
- **`bgm.victory`** ("Victory Fanfare") — OpenGameArt contributor (`fanfare1.ogg`) — https://opengameart.org/content/victory-fanfare (**CC0 1.0**)
- **`bgm.defeat`** ("Game Over Theme II") — Cleyton Kauffman — https://opengameart.org/content/game-over-theme-ii (**CC0 1.0**)

## 4. Real Recorded Foley Sound Effects (`apps/client/public/assets/audio/sfx_*`)
- **50 RPG Sound Effects (Kenney.nl)** — https://opengameart.org/content/50-rpg-sound-effects (**CC0 1.0**)
  - Used for: `sfx.build` (`chop.ogg`), `sfx.sell` (`handleCoins.ogg`), `sfx.sword` (`knifeSlice.ogg`), `sfx.crit` (`knifeSlice2.ogg`)
- **Fantasy Sound Effects Library (Little Robot Sound Factory)** — https://opengameart.org/content/fantasy-sound-effects-library (**CC-BY 3.0**)
  - Used for: `sfx.magic` (`Spell_01.mp3`), `sfx.upgrade` (`Jingle_Achievement_00.mp3`), `sfx.enemy_die` (`Goblin_01.mp3`), `sfx.wave_start` (`Dragon_Growl_00.mp3`), `sfx.life_lost` (`Trap_01.mp3`), `sfx.meteor` (`Spell_04.mp3`), `sfx.ui_click` (`Menu_Select_00.mp3`), `sfx.coin_collect` (`Pickup_Gold_00.mp3`)
- **RPG Sound Pack (artisticdude)** — https://opengameart.org/content/rpg-sound-pack (**CC0 1.0**)
  - Used for: `sfx.reinforcements` (`sword-unsheathe2.wav`)
- **Bow & Arrow Shot** — https://opengameart.org/content/bow-arrow-shot (**CC-BY-SA 3.0**)
  - Used for: `sfx.arrow` (`shoot.ogg`)
- **2 High Quality Explosions** — https://opengameart.org/content/2-high-quality-explosions (**CC-BY 3.0**)
  - Used for: `sfx.cannon` (`exp.mp3.ogg`)
- **Spell Sounds / Zap Pack** — https://opengameart.org/content/spell-sounds-starter-pack (**CC0 / CC-BY 3.0**)
  - Used for: `sfx.lightning` (`zap2e.ogg`)
"""
    (ASSETS_DIR / "ASSETS_CREDITS.md").write_text(credits.strip() + "\n", encoding="utf-8")


def build_qa_contact_sheets(scratch_dir: Path):
    scratch_dir.mkdir(parents=True, exist_ok=True)
    m = json.loads((ASSETS_DIR / "manifest.json").read_text(encoding="utf-8"))

    def checker(w: int, h: int, cell: int = 16) -> Image.Image:
        yy, xx = np.mgrid[0:h, 0:w]
        bg = np.where((((xx // cell) + (yy // cell)) % 2)[:, :, None] == 0, [52, 60, 74], [34, 40, 52]).astype(np.uint8)
        return Image.fromarray(bg, "RGB").convert("RGBA")

    # 1. All 21 painted towers + 2 props over dark checkerboard (exposes any white halo immediately!)
    keys = [k for k in m if k.startswith("tower.")] + ["prop.bastion_gate", "prop.spawn_portal"]
    cols = 6
    rows = math.ceil(len(keys) / cols)
    cw, ch = 176, 192
    sheet = checker(cols * cw, rows * ch)
    d = ImageDraw.Draw(sheet)
    for i, k in enumerate(keys):
        r, c = divmod(i, cols)
        im = Image.open(ASSETS_DIR / m[k].removeprefix("/assets/")).convert("RGBA")
        im.thumbnail((160, 160), Image.Resampling.LANCZOS)
        sheet.alpha_composite(im, (c * cw + (cw - im.width) // 2, r * ch + (168 - im.height) // 2))
        d.text((c * cw + 8, r * ch + 172), k, fill=(244, 240, 224, 255))
    sheet.convert("RGB").save(scratch_dir / "pkg_a_towers_props.png")

    # 2. Portraits + Crisp Ink Unit sample strip
    p_strip = checker(264 * 3, 286)
    dp = ImageDraw.Draw(p_strip)
    for i, pk in enumerate(["portrait.sir_roland", "portrait.lyra", "portrait.boss_warlord"]):
        im = Image.open(ASSETS_DIR / m[pk].removeprefix("/assets/")).convert("RGBA")
        p_strip.alpha_composite(im, (i * 264 + 4, 4))
        dp.text((i * 264 + 8, 264), pk, fill=(248, 232, 164, 255))
    p_strip.convert("RGB").save(scratch_dir / "pkg_a_portraits.png")


def main():
    import sys
    maps_only = "--maps-only" in sys.argv

    print("1/6 Extracting title splash, 21 painted towers, 3 portraits & 2 props...")
    props = build_title_towers_portraits_props()

    print("2/6 Building 6 hand-painted smooth-spline biome maps...")
    build_painted_spline_maps(props)

    if not maps_only:
        print("3/6 Upgrading 17 animated unit sheets with crisp dark ink outlines...")
        upgrade_unit_sheets_with_crisp_ink()

        print("4/6 Importing 16 real recorded Foley SFX...")
        import_real_foley_sfx()

        print("5/6 Updating manifest.json & ASSETS_CREDITS.md...")
        update_manifest_and_credits()

    scratch = Path(r"C:\Users\Nguyen thai tuan\.gemini\antigravity\brain\22d78420-dc12-4b09-a66b-cfd55985797c\scratch")
    if scratch.parent.exists():
        print("6/6 Generating visual QA contact sheets...")
        build_qa_contact_sheets(scratch)

    print("Package A asset pipeline complete!")


if __name__ == "__main__":
    main()
