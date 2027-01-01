#!/usr/bin/env python3
"""
Kingdom Bastion TD — Towers & Regional Enemies Expansion (v2)
Slices & chroma-keys 4 hand-painted magenta-keyed master sheets into:
  - 20 new 192x192 RGBA Tower PNGs (frost_1..4b, tesla_1..4b, alchemist_1..4b, sun_1..4b)
  - 10 new 128x128 RGBA Regional Enemy PNGs (enemy_forest_troll .. enemy_void_drake)
  - 2 new 48x48 RGBA Projectile PNGs (acid_flask.png, sun_beam.png)
Registers all 32 keys in apps/client/public/assets/manifest.json.

Strict output scope:
  - apps/client/public/assets/towers/{frost,tesla,alchemist,sun}_*.png
  - apps/client/public/assets/units/enemy_{new}.png
  - apps/client/public/assets/projectiles/{acid_flask,sun_beam}.png
  - apps/client/public/assets/manifest.json
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent.parent
PAINTED_DIR = ROOT_DIR / "assets-packs" / "painted-art"
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"
TOWERS_DIR = ASSETS_DIR / "towers"
UNITS_DIR = ASSETS_DIR / "units"
PROJ_DIR = ASSETS_DIR / "projectiles"
MANIFEST_PATH = ASSETS_DIR / "manifest.json"

INK = (34, 24, 22, 255)


# =============================================================================
# 1. Precision Two-Stage Magenta Chroma-Key + Color-to-Alpha + Despill
# =============================================================================

def extract_from_magenta(
    crop_rgb: Image.Image,
    has_glow: bool = False,
    bg_dist_thresh: float = 95.0,
    bg_excess_thresh: float = 95.0,
    glow_excess_thresh: float = 28.0,
    glow_dist_thresh: float = 225.0,
    catch_interior_holes: bool = True,
    preserve_crimson: bool = False,
) -> Image.Image:
    """
    Removes solid #FF00FF background using:
      Stage A: Edge-connected flood-fill for outer magenta background.
      Stage B: Strict high-purity neon-magenta interior hole detector (catches arches,
               wing tears, coil gaps without ever punching purple/crimson interiors).
      Stage C: Exact Color-to-Alpha un-premultiplication over #FF00FF on border/glow
               fringes + green-guided magenta despill on 2px opaque perimeter.
    """
    arr = np.array(crop_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Distance to pure #FF00FF (255, 0, 255)
    mdist = np.sqrt((255.0 - r) ** 2 + g ** 2 + (255.0 - b) ** 2)
    min_rb = np.minimum(r, b)
    magenta_excess = min_rb - g

    # Stage A: Edge-connected outer background
    bg_cand = ((mdist < bg_dist_thresh) & (magenta_excess > bg_excess_thresh)).astype(np.uint8)
    _, labels = cv2.connectedComponents(bg_cand, connectivity=4)
    border_labels = set(np.unique(labels[0, :]))
    border_labels.update(np.unique(labels[-1, :]))
    border_labels.update(np.unique(labels[:, 0]))
    border_labels.update(np.unique(labels[:, -1]))
    border_labels.discard(0)
    bg_mask = np.isin(labels, list(border_labels))

    # Stage B: Interior pure neon-magenta holes (arches, coil gaps, wing tears, plasma orb gaps)
    if catch_interior_holes:
        if preserve_crimson:
            hole_cand = (
                (~bg_mask)
                & (mdist < 92.0)
                & (magenta_excess > 135.0)
                & (r > 190.0)
                & (b > 190.0)
                & (g < 85.0)
            ).astype(np.uint8)
            min_d_lim, p30_d_lim = 36.0, 58.0
        else:
            hole_cand = (
                (~bg_mask)
                & (mdist < 155.0)
                & (magenta_excess > 85.0)
                & (r > 135.0)
                & (b > 135.0)
                & (g < 115.0)
            ).astype(np.uint8)
            min_d_lim, p30_d_lim = 92.0, 125.0

        num_h, h_labels, h_stats, _ = cv2.connectedComponentsWithStats(hole_cand, connectivity=4)
        for lbl in range(1, num_h):
            comp = h_labels == lbl
            area = int(h_stats[lbl, cv2.CC_STAT_AREA])
            if area < 3:
                continue
            min_d = float(np.min(mdist[comp]))
            p30_d = float(np.percentile(mdist[comp], 30))
            if min_d < min_d_lim and p30_d < p30_d_lim:
                bg_mask |= comp

    # Stage C: Soft fringe & translucent glow zone connected to bg_mask
    bg_u8 = bg_mask.astype(np.uint8)
    k3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    k5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))

    if has_glow:
        # Flood-fill from bg_mask through magenta-tinted translucent glow/mist/flame pixels
        # Exclude dark opaque outlines (where both R and B are fairly low) and crimson interiors
        glow_cand = (
            (magenta_excess > glow_excess_thresh)
            & (mdist < glow_dist_thresh)
            & ((r > 120.0) | (b > 120.0))
        )
        if preserve_crimson:
            # Crimson sword/cape has R >> B; magenta/glow has B close to R or elevated B
            glow_cand &= (b > 105.0) & ((r - b) < 95.0)
        # Seed with bg_mask + 1px dilation so glow touching bg_mask connects cleanly
        seed = bg_mask | (cv2.dilate(bg_u8, k3, iterations=1) > 0)
        union_cand = (seed | glow_cand).astype(np.uint8)
        _, g_labels = cv2.connectedComponents(union_cand, connectivity=8)
        bg_glow_labels = set(np.unique(g_labels[bg_mask]))
        bg_glow_labels.discard(0)
        transition_zone = np.isin(g_labels, list(bg_glow_labels)) & (~bg_mask)
        # Also always include immediate 2px ring around bg_mask for AA edges
        aa_ring = (cv2.dilate(bg_u8, k5, iterations=1) > 0) & (~bg_mask)
        transition_zone |= aa_ring & (magenta_excess > 12.0)
    else:
        aa_ring1 = (cv2.dilate(bg_u8, k3, iterations=1) > 0) & (~bg_mask)
        aa_ring2 = (cv2.dilate(bg_u8, k5, iterations=1) > 0) & (~bg_mask) & (~aa_ring1)
        transition_zone = (aa_ring1 & (magenta_excess > 10.0)) | (
            aa_ring2 & (magenta_excess > 36.0) & (mdist < 175.0)
        )
        if preserve_crimson:
            transition_zone &= (b > 85.0) | (mdist < 120.0)

    # Exact Color-to-Alpha over #FF00FF = (255, 0, 255)
    # Minimum alpha that yields valid [0, 255] foreground RGB when un-blending (255, 0, 255):
    c2a_alpha = np.maximum(
        np.maximum((255.0 - r) / 255.0, g / 255.0),
        (255.0 - b) / 255.0,
    )
    # Slight soft boost so thin highlights / glow wisps stay vivid and never vanish
    if has_glow:
        soft_alpha = np.clip((c2a_alpha - 0.04) / 0.88, 0.0, 1.0)
        # Keep crisp dark outlines near background solid enough
        dark_outline = (r < 95.0) & (g < 85.0) & (b < 95.0)
        soft_alpha = np.where(dark_outline, np.maximum(soft_alpha, np.clip(c2a_alpha * 1.15, 0.0, 1.0)), soft_alpha)
    else:
        soft_alpha = np.clip((c2a_alpha - 0.05) / 0.78, 0.0, 1.0)

    alpha = np.ones((h, w), dtype=np.float32)
    alpha[bg_mask] = 0.0
    alpha = np.where(transition_zone, np.minimum(alpha, soft_alpha), alpha)

    # Un-premultiply #FF00FF background from all semi-transparent transition pixels
    rgb_out = arr.copy()
    semi = transition_zone & (alpha > 0.015) & (alpha < 0.995)
    safe_a = np.maximum(alpha, 0.08)
    un_r = (r - (1.0 - alpha) * 255.0) / safe_a
    un_g = g / safe_a
    un_b = (b - (1.0 - alpha) * 255.0) / safe_a
    rgb_out[:, :, 0] = np.where(semi, np.clip(un_r, 0.0, 255.0), r)
    rgb_out[:, :, 1] = np.where(semi, np.clip(un_g, 0.0, 255.0), g)
    rgb_out[:, :, 2] = np.where(semi, np.clip(un_b, 0.0, 255.0), b)

    # Perimeter magenta despill (eliminates JPEG 4:2:0 pink ringing on dark ink outlines)
    trans_u8 = (alpha < 0.85).astype(np.uint8)
    edge_band = (cv2.dilate(trans_u8, k5, iterations=1) > 0) & (alpha > 0.02)
    rr, gg, bb = rgb_out[:, :, 0], rgb_out[:, :, 1], rgb_out[:, :, 2]
    # True magenta spill has both R and B elevated above G with R ~= B
    rb_min = np.minimum(rr, bb)
    rb_diff = np.abs(rr - bb)
    spill = np.maximum(0.0, rb_min - gg)
    if preserve_crimson:
        # Don't touch crimson/purple pixels with large R-B imbalance unless right on border
        is_magenta_cast = edge_band & (spill > 10.0) & (rb_diff < 55.0)
    else:
        is_magenta_cast = edge_band & (spill > 8.0) & (rb_diff < 75.0)

    despill_amt = np.where(is_magenta_cast, spill * 0.88, 0.0)
    rgb_out[:, :, 0] = np.clip(rr - despill_amt, 0.0, 255.0)
    rgb_out[:, :, 2] = np.clip(bb - despill_amt, 0.0, 255.0)

    # Also clamp any leftover semi-transparent pink dust on outer edge
    outer_halo = (alpha > 0.01) & (alpha < 0.35)
    rr2, gg2, bb2 = rgb_out[:, :, 0], rgb_out[:, :, 1], rgb_out[:, :, 2]
    pink_dust = outer_halo & ((np.minimum(rr2, bb2) - gg2) > 45.0) & (np.abs(rr2 - bb2) < 40.0)
    alpha = np.where(pink_dust, 0.0, alpha)

    alpha_u8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    # Remove tiny isolated stray dust speckles (< 14 px)
    fg_bin = (alpha_u8 > 22).astype(np.uint8)
    num_fg, fg_labels, stats, _ = cv2.connectedComponentsWithStats(fg_bin, connectivity=8)
    for lbl in range(1, num_fg):
        if stats[lbl, cv2.CC_STAT_AREA] < 14:
            alpha_u8[fg_labels == lbl] = 0

    return Image.fromarray(
        np.dstack([np.clip(rgb_out, 0, 255).astype(np.uint8), alpha_u8]),
        mode="RGBA",
    )


def split_grid(img: Image.Image, cols: int, rows: int, margin: int = 2) -> List[List[Image.Image]]:
    cw, ch = img.width // cols, img.height // rows
    return [
        [
            img.crop((c * cw + margin, r * ch + margin, (c + 1) * cw - margin, (r + 1) * ch - margin))
            for c in range(cols)
        ]
        for r in range(rows)
    ]


def tight_crop_rgba(sprite: Image.Image, alpha_thresh: int = 12) -> Image.Image:
    arr = np.array(sprite)
    ys, xs = np.where(arr[:, :, 3] >= alpha_thresh)
    if len(xs) == 0:
        return sprite
    x0, x1 = max(0, int(xs.min()) - 1), min(sprite.width, int(xs.max()) + 2)
    y0, y1 = max(0, int(ys.min()) - 1), min(sprite.height, int(ys.max()) + 2)
    return sprite.crop((x0, y0, x1, y1))


# =============================================================================
# 2. Color Grading & Procedural Tier Enhancement Helpers (Towers)
# =============================================================================

def shift_hsv_selective(
    img: Image.Image,
    hue_range: Tuple[float, float],
    hue_shift_deg: float,
    sat_mult: float = 1.0,
    val_mult: float = 1.0,
    min_sat: float = 0.18,
    min_val: float = 0.15,
    feather: float = 12.0,
) -> Image.Image:
    """Smoothly shifts hue/sat/val ONLY within a target hue range [h_lo, h_hi] in degrees (0..360)."""
    arr = np.array(img.convert("RGBA"))
    rgb = arr[:, :, :3]
    alpha = arr[:, :, 3]
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    h_deg = hsv[:, :, 0] * 2.0  # 0..360
    s_norm = hsv[:, :, 1] / 255.0
    v_norm = hsv[:, :, 2] / 255.0

    h_lo, h_hi = hue_range
    # Compute smooth angular inclusion weight w in [0, 1]
    if h_lo <= h_hi:
        dist_lo = h_lo - h_deg
        dist_hi = h_deg - h_hi
        dist_out = np.maximum(0.0, np.maximum(dist_lo, dist_hi))
    else:
        # Wraps around 360/0 (e.g., reds 330..45)
        inside = (h_deg >= h_lo) | (h_deg <= h_hi)
        dist_to_lo = np.where(h_deg < h_lo, h_lo - h_deg, 0.0)
        dist_to_hi = np.where(h_deg > h_hi, h_deg - h_hi, 0.0)
        dist_out = np.where(inside, 0.0, np.minimum(dist_to_lo, dist_to_hi))

    w_hue = np.clip(1.0 - dist_out / max(1.0, feather), 0.0, 1.0)
    w_sat = np.clip((s_norm - min_sat) / 0.12, 0.0, 1.0)
    w_val = np.clip((v_norm - min_val) / 0.12, 0.0, 1.0)
    weight = w_hue * w_sat * w_val * (alpha > 8).astype(np.float32)

    new_h_deg = (h_deg + hue_shift_deg * weight) % 360.0
    hsv[:, :, 0] = new_h_deg / 2.0
    hsv[:, :, 1] = np.clip(hsv[:, :, 1] * (1.0 + (sat_mult - 1.0) * weight), 0.0, 255.0)
    hsv[:, :, 2] = np.clip(hsv[:, :, 2] * (1.0 + (val_mult - 1.0) * weight), 0.0, 255.0)

    out_rgb = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)
    return Image.fromarray(np.dstack([out_rgb, alpha]), mode="RGBA")


def tint_rgba_subtle(
    img: Image.Image,
    rgb_mult: Tuple[float, float, float],
    sat_mult: float = 1.0,
    contrast_mult: float = 1.0,
) -> Image.Image:
    """Applies subtle balanced color/saturation/contrast grading preserving alpha."""
    rgba = img.convert("RGBA")
    r, g, b, a = rgba.split()
    rgb = Image.merge("RGB", (r, g, b))
    if sat_mult != 1.0:
        rgb = ImageEnhance.Color(rgb).enhance(sat_mult)
    if contrast_mult != 1.0:
        rgb = ImageEnhance.Contrast(rgb).enhance(contrast_mult)
    arr = np.array(rgb, dtype=np.float32)
    arr[:, :, 0] = np.clip(arr[:, :, 0] * rgb_mult[0], 0, 255)
    arr[:, :, 1] = np.clip(arr[:, :, 1] * rgb_mult[1], 0, 255)
    arr[:, :, 2] = np.clip(arr[:, :, 2] * rgb_mult[2], 0, 255)
    return Image.fromarray(np.dstack([arr.astype(np.uint8), np.array(a)]), mode="RGBA")


def make_ground_shadow(size: int, rx: int, ry: int, cy: int, opacity: int = 86) -> Image.Image:
    """Soft contact drop shadow for grounding towers & ground enemies."""
    sh = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(sh)
    cx = size // 2
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(18, 12, 16, opacity))
    return sh.filter(ImageFilter.GaussianBlur(radius=max(2.0, size * 0.025)))


def make_plinth_ring(
    slot_img: Image.Image,
    out_size: int,
    scale_x: float,
    scale_y: float,
    bottom_y: int,
    tint_rgb: Tuple[float, float, float],
    glow_color: Optional[Tuple[int, int, int]] = None,
    glow_alpha: int = 75,
) -> Image.Image:
    """Creates a clean tinted stone plinth base ring from slot.png for T2/T3 escalation."""
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    sl = tight_crop_rgba(slot_img, 18)
    tw = max(16, int(round(out_size * scale_x)))
    th = max(12, int(round(tw * (sl.height / max(1, sl.width)) * scale_y)))
    sl_r = sl.resize((tw, th), Image.Resampling.LANCZOS)
    sl_r = tint_rgba_subtle(sl_r, tint_rgb, sat_mult=1.08, contrast_mult=1.06)

    ox = (out_size - tw) // 2
    oy = bottom_y - th
    if glow_color is not None:
        glow = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        pad = 6
        gd.ellipse(
            (ox - pad, oy + int(th * 0.14), ox + tw + pad, oy + th + 3),
            outline=(*glow_color, glow_alpha),
            width=4,
        )
        glow = glow.filter(ImageFilter.GaussianBlur(radius=4.5))
        canvas = Image.alpha_composite(canvas, glow)

    canvas.alpha_composite(sl_r, (ox, oy))
    return canvas


def draw_radial_aura(
    size: int,
    cx: int,
    cy: int,
    radius: float,
    color: Tuple[int, int, int],
    peak_alpha: float = 0.55,
    rays: int = 0,
) -> Image.Image:
    """Soft painterly radial aura + optional sunburst/crystal rays."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    dx = xx - cx
    dy = yy - cy
    dist = np.sqrt(dx * dx + dy * dy)
    base = np.clip(1.0 - dist / max(1.0, radius), 0.0, 1.0) ** 2.1

    if rays > 0:
        ang = np.arctan2(dy, dx)
        ray_mod = 0.55 + 0.45 * (np.maximum(0.0, np.cos(ang * rays)) ** 3.0)
        ray_env = np.clip(1.0 - dist / max(1.0, radius * 1.18), 0.0, 1.0) ** 1.4
        base = np.maximum(base, ray_env * ray_mod * 0.72)

    alpha = np.clip(base * peak_alpha * 255.0, 0, 255).astype(np.uint8)
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[:, :, 0] = color[0]
    arr[:, :, 1] = color[1]
    arr[:, :, 2] = color[2]
    arr[:, :, 3] = alpha
    return Image.fromarray(arr, mode="RGBA")


def draw_floating_accents(
    size: int,
    kind: str,
    accent_color: Tuple[int, int, int],
    core_color: Tuple[int, int, int] = (245, 252, 255),
) -> Image.Image:
    """Adds crisp 4x-supersampled elemental crown accents (shards, sparks, bubbles, star flares) for T3/T4."""
    s = size * 4
    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)

    def diamond(cx: float, cy: float, rx: float, ry: float, tilt: float = 0.0) -> None:
        pts = [(0, -ry), (rx, 0), (0, ry), (-rx, 0)]
        ct, st = math.cos(tilt), math.sin(tilt)
        rpts = [(cx + x * ct - y * st, cy + x * st + y * ct) for x, y in pts]
        gd.ellipse((cx - rx * 2.2, cy - ry * 1.8, cx + rx * 2.2, cy + ry * 1.8), fill=(*accent_color, 130))
        d.polygon(rpts, fill=(*accent_color, 255), outline=INK, width=6)
        in_pts = [(cx + (x * 0.5) * ct - (y * 0.5) * st, cy + (x * 0.5) * st + (y * 0.5) * ct) for x, y in pts]
        d.polygon(in_pts, fill=(*core_color, 230))

    if kind == "frost_shards":
        diamond(s * 0.17, s * 0.34, s * 0.022, s * 0.052, -0.25)
        diamond(s * 0.83, s * 0.34, s * 0.022, s * 0.052, 0.25)
        diamond(s * 0.23, s * 0.19, s * 0.015, s * 0.036, -0.18)
        diamond(s * 0.77, s * 0.19, s * 0.015, s * 0.036, 0.18)
    elif kind == "frost_lances":
        diamond(s * 0.14, s * 0.36, s * 0.024, s * 0.068, -0.32)
        diamond(s * 0.86, s * 0.36, s * 0.024, s * 0.068, 0.32)
        diamond(s * 0.22, s * 0.15, s * 0.018, s * 0.048, -0.20)
        diamond(s * 0.78, s * 0.15, s * 0.018, s * 0.048, 0.20)
    elif kind == "lightning_arcs":
        bolts = [
            [(0.18, 0.28), (0.25, 0.22), (0.21, 0.16), (0.31, 0.11)],
            [(0.82, 0.28), (0.75, 0.22), (0.79, 0.16), (0.69, 0.11)],
            [(0.34, 0.09), (0.43, 0.06), (0.50, 0.09), (0.58, 0.05), (0.66, 0.09)],
        ]
        for bolt in bolts:
            pts = [(x * s, y * s) for x, y in bolt]
            gd.line(pts, fill=(*accent_color, 180), width=26, joint="curve")
            d.line(pts, fill=(*accent_color, 255), width=12, joint="curve")
            d.line(pts, fill=(*core_color, 255), width=5, joint="curve")
    elif kind == "acid_bubbles":
        bubbles = [
            (0.24, 0.24, 0.024),
            (0.76, 0.26, 0.022),
            (0.56, 0.10, 0.028),
            (0.45, 0.08, 0.018),
            (0.66, 0.14, 0.016),
        ]
        for bx, by, br in bubbles:
            cx, cy, r = bx * s, by * s, br * s
            gd.ellipse((cx - r * 2.0, cy - r * 2.0, cx + r * 2.0, cy + r * 2.0), fill=(*accent_color, 120))
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*accent_color, 240), outline=INK, width=6)
            d.ellipse((cx - r * 0.45, cy - r * 0.48, cx + r * 0.1, cy - r * 0.02), fill=(*core_color, 230))
    elif kind == "fire_embers":
        embers = [
            (0.22, 0.24, 0.020),
            (0.78, 0.22, 0.022),
            (0.37, 0.10, 0.018),
            (0.64, 0.11, 0.020),
            (0.50, 0.06, 0.024),
        ]
        for bx, by, br in embers:
            cx, cy, r = bx * s, by * s, br * s
            gd.ellipse((cx - r * 2.4, cy - r * 2.4, cx + r * 2.4, cy + r * 2.4), fill=(*accent_color, 150))
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*accent_color, 255), outline=(90, 26, 12, 230), width=5)
            d.ellipse((cx - r * 0.45, cy - r * 0.45, cx + r * 0.45, cy + r * 0.45), fill=(*core_color, 245))
    elif kind == "sun_sparkles":
        stars = [
            (0.22, 0.21, 0.036),
            (0.78, 0.21, 0.036),
            (0.50, 0.07, 0.044),
        ]
        for sx, sy, sr in stars:
            cx, cy, r = sx * s, sy * s, sr * s
            gd.ellipse((cx - r * 1.6, cy - r * 1.6, cx + r * 1.6, cy + r * 1.6), fill=(*accent_color, 130))
            pts = [
                (cx, cy - r),
                (cx + r * 0.26, cy - r * 0.26),
                (cx + r, cy),
                (cx + r * 0.26, cy + r * 0.26),
                (cx, cy + r),
                (cx - r * 0.26, cy + r * 0.26),
                (cx - r, cy),
                (cx - r * 0.26, cy - r * 0.26),
            ]
            d.polygon(pts, fill=(*accent_color, 255), outline=(120, 72, 14, 235), width=5)
            in_pts = [(cx + (px - cx) * 0.55, cy + (py - cy) * 0.55) for px, py in pts]
            d.polygon(in_pts, fill=(*core_color, 245))

    glow = glow.filter(ImageFilter.GaussianBlur(radius=14))
    comp = Image.alpha_composite(glow, layer)
    return comp.resize((size, size), Image.Resampling.LANCZOS)


def compose_tower(
    sprite: Image.Image,
    out_size: int = 192,
    fill_ratio: float = 0.88,
    bottom_y: int = 184,
    plinth: Optional[Image.Image] = None,
    back_aura: Optional[Image.Image] = None,
    front_accents: Optional[Image.Image] = None,
    shadow_rx: int = 62,
    shadow_ry: int = 24,
    shadow_opacity: int = 72,
) -> Image.Image:
    """Composes a crisp bottom-anchored 192x192 RGBA tower with optional shadow, plinth, aura, and accents."""
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))

    # Ground contact shadow
    if shadow_opacity > 0:
        sh = make_ground_shadow(out_size, shadow_rx, shadow_ry, bottom_y - 10, shadow_opacity)
        canvas = Image.alpha_composite(canvas, sh)

    if plinth is not None:
        canvas = Image.alpha_composite(canvas, plinth)

    if back_aura is not None:
        canvas = Image.alpha_composite(canvas, back_aura)

    cropped = tight_crop_rgba(sprite, 14)
    max_dim = int(round(out_size * fill_ratio))
    scale = min(max_dim / max(1, cropped.width), max_dim / max(1, cropped.height))
    nw = max(1, int(round(cropped.width * scale)))
    nh = max(1, int(round(cropped.height * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    ox = (out_size - nw) // 2
    oy = max(2, bottom_y - nh)
    canvas.alpha_composite(resized, (ox, oy))

    if front_accents is not None:
        canvas = Image.alpha_composite(canvas, front_accents)

    return canvas


# =============================================================================
# 3. Build All 20 New Towers (192x192 RGBA)
# =============================================================================

def clean_sun_mirror_halo(img: Image.Image) -> Image.Image:
    """
    Removes residual salmon/rose cast from the golden solar mirror glow in sun_base
    (including enclosed rays between golden sun-spikes around the mirror):
    In the top 36% of sun_base there is ONLY ivory/gold mirror & golden sunburst glow,
    so any rose-pink pixel (high R, elevated B relative to G) is pure #FF00FF bleed
    and converts cleanly into translucent warm sunlit gold.
    """
    arr = np.array(img.convert("RGBA"), dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]

    yy = np.arange(h, dtype=np.float32)[:, None]
    top_zone = yy < (h * 0.36)

    # Salmon/rose bleed: high R, B close to or exceeding G (pure gold has G >> B, ivory has R ~= G ~= B)
    rose_cast = top_zone & (a > 8.0) & (r > 175.0) & ((r - g) > 28.0) & ((b - g) > -28.0)

    if np.any(rose_cast):
        m_frac = np.clip((b - g * 0.38) / 215.0, 0.0, 0.92)
        new_a = np.clip(a * (1.0 - m_frac * 0.90), 0.0, 255.0)
        # Convert any remaining semi-transparent halo into pure warm sunlit gold
        new_r = np.clip(r * 1.03, 0.0, 255.0)
        new_g = np.clip(g + m_frac * 155.0, 0.0, 255.0)
        new_b = np.clip(b - m_frac * 185.0, 0.0, 255.0)
        arr[:, :, 0] = np.where(rose_cast, new_r, r)
        arr[:, :, 1] = np.where(rose_cast, new_g, g)
        arr[:, :, 2] = np.where(rose_cast, new_b, b)
        arr[:, :, 3] = np.where(rose_cast, new_a, a)

    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")


def save_optimized_rgba(img: Image.Image, out_path: Path, quantize_colors: Optional[int] = None) -> None:
    """Saves crisp RGBA PNG; optional 256-color FASTOCTREE palette keeps full 8-bit alpha at ~40% size."""
    if quantize_colors is not None:
        q = img.quantize(colors=quantize_colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        q.save(out_path, optimize=True)
    else:
        img.save(out_path, optimize=True)


def build_new_towers() -> Dict[str, str]:
    print("[1/3] Slicing & crafting 20 new 192x192 towers...")
    TOWERS_DIR.mkdir(parents=True, exist_ok=True)

    slot_img = Image.open(TOWERS_DIR / "slot.png").convert("RGBA")

    sheet_ft = Image.open(PAINTED_DIR / "sheet_new_towers_frost_tesla.jpg").convert("RGB")
    grid_ft = split_grid(sheet_ft, 2, 2, margin=2)

    sheet_as = Image.open(PAINTED_DIR / "sheet_new_towers_alchemist_sun.jpg").convert("RGB")
    grid_as = split_grid(sheet_as, 2, 2, margin=2)

    # Extract clean RGBA masters
    frost_base = extract_from_magenta(grid_ft[0][0], has_glow=True, glow_excess_thresh=30.0)
    frost_t4 = extract_from_magenta(grid_ft[0][1], has_glow=True, glow_excess_thresh=30.0)
    tesla_base = extract_from_magenta(grid_ft[1][0], has_glow=True, glow_excess_thresh=24.0)
    tesla_t4 = extract_from_magenta(grid_ft[1][1], has_glow=True, glow_excess_thresh=22.0)

    alch_base = extract_from_magenta(grid_as[0][0], has_glow=True, glow_excess_thresh=26.0)
    alch_t4 = extract_from_magenta(grid_as[0][1], has_glow=True, glow_excess_thresh=24.0)
    sun_base = clean_sun_mirror_halo(
        extract_from_magenta(grid_as[1][0], has_glow=True, glow_excess_thresh=16.0, glow_dist_thresh=245.0)
    )
    sun_t4 = extract_from_magenta(grid_as[1][1], has_glow=True, glow_excess_thresh=20.0)

    manifest_entries: Dict[str, str] = {}

    def save_tower(tid: str, img: Image.Image) -> None:
        out_path = TOWERS_DIR / f"{tid}.png"
        # Keep full 32-bit RGBA on radiant sunburst towers so soft alpha rays have zero banding
        q_colors = None if tid in {"sun_3", "sun_4a", "sun_4b"} else 256
        save_optimized_rgba(img, out_path, quantize_colors=q_colors)
        manifest_entries[f"tower.{tid}"] = f"/assets/towers/{tid}.png"

    # --- LINE 1: FROST SPIRE (frost_1 .. frost_4b) ---
    # T1: Frost Totem — compact outpost, natural snow & stone
    save_tower(
        "frost_1",
        compose_tower(
            tint_rgba_subtle(frost_base, (0.96, 0.98, 1.00), sat_mult=0.90),
            fill_ratio=0.75,
            bottom_y=181,
            shadow_rx=54,
            shadow_ry=20,
        ),
    )
    # T2: Glacial Obelisk — larger on frosted stone plinth + crisp cyan top glow
    save_tower(
        "frost_2",
        compose_tower(
            tint_rgba_subtle(frost_base, (0.96, 1.02, 1.08), sat_mult=1.08, contrast_mult=1.04),
            fill_ratio=0.82,
            bottom_y=177,
            plinth=make_plinth_ring(slot_img, 192, 0.80, 0.88, 187, (0.88, 1.02, 1.18), (95, 220, 255), 68),
            back_aura=draw_radial_aura(192, 96, 48, 56, (105, 225, 255), 0.42),
            shadow_rx=66,
            shadow_ry=24,
        ),
    )
    # T3: Blizzard Spire — tall frost spire on icy rune plinth + floating glacial shards
    save_tower(
        "frost_3",
        compose_tower(
            tint_rgba_subtle(frost_base, (0.92, 1.04, 1.14), sat_mult=1.18, contrast_mult=1.07),
            fill_ratio=0.88,
            bottom_y=174,
            plinth=make_plinth_ring(slot_img, 192, 0.86, 0.90, 188, (0.80, 1.04, 1.24), (70, 220, 255), 105),
            back_aura=draw_radial_aura(192, 96, 62, 74, (85, 215, 255), 0.54, rays=8),
            front_accents=draw_floating_accents(192, "frost_shards", (95, 225, 255), (235, 252, 255)),
            shadow_rx=72,
            shadow_ry=26,
        ),
    )
    # T4A: Cryo Sovereign — flagship painted glacial citadel
    save_tower(
        "frost_4a",
        compose_tower(
            tint_rgba_subtle(frost_t4, (0.97, 1.02, 1.06), sat_mult=1.08, contrast_mult=1.05),
            fill_ratio=0.94,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 56, 76, (90, 225, 255), 0.50, rays=6),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )
    # T4B: Rime Lancer — midnight sapphire & glacial-violet armor-piercing sniper citadel
    frost_4b_art = shift_hsv_selective(frost_t4, (175, 235), +42.0, sat_mult=1.22, val_mult=0.95, min_sat=0.14)
    frost_4b_art = tint_rgba_subtle(frost_4b_art, (0.94, 0.90, 1.12), sat_mult=1.10, contrast_mult=1.08)
    save_tower(
        "frost_4b",
        compose_tower(
            frost_4b_art,
            fill_ratio=0.94,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 56, 78, (140, 130, 255), 0.54, rays=8),
            front_accents=draw_floating_accents(192, "frost_lances", (155, 145, 255), (242, 240, 255)),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )

    # --- LINE 2: STORM CONDUIT / TESLA (tesla_1 .. tesla_4b) ---
    # T1: Spark Pillar — compact stone-and-copper spark tower
    save_tower(
        "tesla_1",
        compose_tower(
            tint_rgba_subtle(tesla_base, (0.97, 0.97, 0.99), sat_mult=0.90),
            fill_ratio=0.75,
            bottom_y=181,
            shadow_rx=54,
            shadow_ry=20,
        ),
    )
    # T2: Storm Spire — energized on iron-bronze stone plinth + crackling blue crown
    save_tower(
        "tesla_2",
        compose_tower(
            tint_rgba_subtle(tesla_base, (1.00, 1.02, 1.06), sat_mult=1.08, contrast_mult=1.04),
            fill_ratio=0.82,
            bottom_y=177,
            plinth=make_plinth_ring(slot_img, 192, 0.80, 0.88, 187, (0.94, 0.96, 1.08), (85, 195, 255), 72),
            back_aura=draw_radial_aura(192, 96, 46, 58, (80, 195, 255), 0.44),
            shadow_rx=66,
            shadow_ry=24,
        ),
    )
    # T3: Tempest Conduit — surging copper-rune plinth + triple-arc electric corona
    save_tower(
        "tesla_3",
        compose_tower(
            tint_rgba_subtle(tesla_base, (1.03, 1.03, 1.10), sat_mult=1.18, contrast_mult=1.07),
            fill_ratio=0.88,
            bottom_y=174,
            plinth=make_plinth_ring(slot_img, 192, 0.86, 0.90, 188, (0.98, 0.92, 1.12), (90, 210, 255), 108),
            back_aura=draw_radial_aura(192, 96, 50, 74, (80, 200, 255), 0.52, rays=10),
            front_accents=draw_floating_accents(192, "lightning_arcs", (90, 215, 255), (242, 252, 255)),
            shadow_rx=72,
            shadow_ry=26,
        ),
    )
    # T4A: Thunderlord Spire — flagship copper-brass plasma citadel
    save_tower(
        "tesla_4a",
        compose_tower(
            tint_rgba_subtle(tesla_t4, (1.03, 1.01, 1.03), sat_mult=1.08, contrast_mult=1.05),
            fill_ratio=0.94,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 42, 72, (70, 230, 255), 0.54, rays=8),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )
    # T4B: Arc Capacitor — dark storm-steel & royal violet-indigo overcharge citadel
    tesla_4b_art = shift_hsv_selective(tesla_t4, (150, 230), +88.0, sat_mult=1.30, val_mult=1.04, min_sat=0.14)
    tesla_4b_art = shift_hsv_selective(tesla_4b_art, (12, 48), -8.0, sat_mult=0.52, val_mult=0.92, min_sat=0.15)
    tesla_4b_art = tint_rgba_subtle(tesla_4b_art, (0.96, 0.94, 1.12), sat_mult=1.08, contrast_mult=1.08)
    save_tower(
        "tesla_4b",
        compose_tower(
            tesla_4b_art,
            fill_ratio=0.94,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 44, 76, (175, 115, 255), 0.56, rays=10),
            front_accents=draw_floating_accents(192, "lightning_arcs", (185, 120, 255), (248, 238, 255)),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )

    # --- LINE 3: PLAGUE ALCHEMIST (alchemist_1 .. alchemist_4b) ---
    # T1: Brewery Tower — rustic timber-framed alchemist workshop
    save_tower(
        "alchemist_1",
        compose_tower(
            tint_rgba_subtle(alch_base, (0.98, 0.98, 0.96), sat_mult=0.90),
            fill_ratio=0.76,
            bottom_y=182,
            shadow_rx=54,
            shadow_ry=20,
        ),
    )
    # T2: Apothecary Lab — larger on mossy stone plinth + brighter emerald cauldron glow
    save_tower(
        "alchemist_2",
        compose_tower(
            tint_rgba_subtle(alch_base, (0.98, 1.04, 0.96), sat_mult=1.08, contrast_mult=1.04),
            fill_ratio=0.83,
            bottom_y=177,
            plinth=make_plinth_ring(slot_img, 192, 0.80, 0.88, 187, (0.90, 1.06, 0.88), (95, 240, 85), 68),
            back_aura=draw_radial_aura(192, 102, 52, 56, (90, 240, 80), 0.40),
            shadow_rx=66,
            shadow_ry=24,
        ),
    )
    # T3: Plague Cauldron — venomous emerald rune plinth + bubbling acid fumes
    save_tower(
        "alchemist_3",
        compose_tower(
            tint_rgba_subtle(alch_base, (0.95, 1.08, 0.94), sat_mult=1.18, contrast_mult=1.07),
            fill_ratio=0.89,
            bottom_y=174,
            plinth=make_plinth_ring(slot_img, 192, 0.86, 0.90, 188, (0.86, 1.12, 0.84), (80, 250, 75), 108),
            back_aura=draw_radial_aura(192, 102, 54, 72, (85, 245, 75), 0.50),
            front_accents=draw_floating_accents(192, "acid_bubbles", (95, 248, 70), (230, 255, 190)),
            shadow_rx=72,
            shadow_ry=26,
        ),
    )
    # T4A: Blight Alchemist — radioactive EMERALD-ACID fortress (recolor orange fire/vats -> neon blight green!)
    alch_4a_art = shift_hsv_selective(alch_t4, (8, 56), +76.0, sat_mult=1.22, val_mult=1.04, min_sat=0.38, min_val=0.35)
    alch_4a_art = tint_rgba_subtle(alch_4a_art, (0.93, 1.04, 0.95), sat_mult=1.08, contrast_mult=1.06)
    save_tower(
        "alchemist_4a",
        compose_tower(
            alch_4a_art,
            fill_ratio=0.94,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 46, 74, (80, 250, 75), 0.52),
            front_accents=draw_floating_accents(192, "acid_bubbles", (90, 250, 75), (228, 255, 185)),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )
    # T4B: Wildfire Chemist — roaring MOLTEN ORANGE-CRIMSON napalm fortress (recolor green fire/vats -> blazing amber!)
    alch_4b_art = shift_hsv_selective(alch_t4, (65, 155), -78.0, sat_mult=1.25, val_mult=1.08, min_sat=0.32, min_val=0.25)
    alch_4b_art = tint_rgba_subtle(alch_4b_art, (1.07, 0.99, 0.92), sat_mult=1.10, contrast_mult=1.06)
    save_tower(
        "alchemist_4b",
        compose_tower(
            alch_4b_art,
            fill_ratio=0.94,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 44, 76, (255, 130, 30), 0.54, rays=8),
            front_accents=draw_floating_accents(192, "fire_embers", (255, 135, 30), (255, 245, 175)),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )

    # --- LINE 4: SUN SANCTUM (sun_1 .. sun_4b) ---
    # T1: Sun Shrine — compact marble solar rotunda
    save_tower(
        "sun_1",
        compose_tower(
            tint_rgba_subtle(sun_base, (0.99, 0.98, 0.96), sat_mult=0.90),
            fill_ratio=0.76,
            bottom_y=182,
            shadow_rx=54,
            shadow_ry=20,
        ),
    )
    # T2: Solar Beacon — gilded sandstone plinth + warm golden halo behind mirror
    save_tower(
        "sun_2",
        compose_tower(
            tint_rgba_subtle(sun_base, (1.03, 1.01, 0.96), sat_mult=1.08, contrast_mult=1.04),
            fill_ratio=0.83,
            bottom_y=177,
            plinth=make_plinth_ring(slot_img, 192, 0.80, 0.88, 187, (1.10, 1.04, 0.86), (255, 210, 85), 74),
            back_aura=draw_radial_aura(192, 96, 44, 62, (255, 215, 90), 0.48),
            shadow_rx=66,
            shadow_ry=24,
        ),
    )
    # T3: Dawn Prism — radiant sun-carved marble plinth + sunburst rays & prism sparkles
    save_tower(
        "sun_3",
        compose_tower(
            tint_rgba_subtle(sun_base, (1.05, 1.03, 0.95), sat_mult=1.16, contrast_mult=1.06),
            fill_ratio=0.89,
            bottom_y=174,
            plinth=make_plinth_ring(slot_img, 192, 0.86, 0.90, 188, (1.16, 1.06, 0.84), (255, 215, 75), 112),
            back_aura=draw_radial_aura(192, 96, 46, 78, (255, 215, 75), 0.56, rays=12),
            front_accents=draw_floating_accents(192, "sun_sparkles", (255, 220, 85), (255, 252, 230)),
            shadow_rx=72,
            shadow_ry=26,
        ),
    )
    # T4A: Radiant Obelisk — flagship dazzling solar gold & ivory cathedral
    save_tower(
        "sun_4a",
        compose_tower(
            tint_rgba_subtle(sun_t4, (1.04, 1.02, 0.96), sat_mult=1.10, contrast_mult=1.05),
            fill_ratio=0.95,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 38, 82, (255, 222, 85), 0.62, rays=12),
            front_accents=draw_floating_accents(192, "sun_sparkles", (255, 228, 95), (255, 255, 238)),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )
    # T4B: Templar Belltower — royal Templar crimson & burnished amber-bronze sanctuary
    sun_4b_art = shift_hsv_selective(sun_t4, (32, 65), -18.0, sat_mult=1.28, val_mult=0.96, min_sat=0.22)
    sun_4b_art = shift_hsv_selective(sun_4b_art, (340, 20), -4.0, sat_mult=1.35, val_mult=1.04, min_sat=0.25)
    sun_4b_art = tint_rgba_subtle(sun_4b_art, (1.07, 0.94, 0.90), sat_mult=1.10, contrast_mult=1.07)
    save_tower(
        "sun_4b",
        compose_tower(
            sun_4b_art,
            fill_ratio=0.95,
            bottom_y=185,
            back_aura=draw_radial_aura(192, 96, 44, 78, (255, 130, 65), 0.54, rays=8),
            front_accents=draw_floating_accents(192, "sun_sparkles", (255, 165, 65), (255, 245, 210)),
            shadow_rx=74,
            shadow_ry=26,
        ),
    )

    print(f"  -> Saved {len(manifest_entries)} new towers into {TOWERS_DIR}")
    return manifest_entries


# =============================================================================
# 4. Build All 10 New Regional Enemies (128x128 RGBA)
# =============================================================================

def compose_enemy(
    sprite: Image.Image,
    out_size: int = 128,
    fill_ratio: float = 0.86,
    is_flyer: bool = False,
    foot_y: int = 116,
) -> Image.Image:
    """Centers enemy cleanly on 128x128 transparent canvas (feet y=116 for ground, centered for flyers)."""
    canvas = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    cropped = tight_crop_rgba(sprite, 14)

    max_w = int(round(out_size * fill_ratio))
    max_h = int(round(out_size * (fill_ratio if is_flyer else min(fill_ratio, (foot_y - 4) / out_size))))
    scale = min(max_w / max(1, cropped.width), max_h / max(1, cropped.height))
    nw = max(1, int(round(cropped.width * scale)))
    nh = max(1, int(round(cropped.height * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    ox = (out_size - nw) // 2
    if is_flyer:
        oy = (out_size - nh) // 2
    else:
        oy = max(2, foot_y - nh)

    canvas.alpha_composite(resized, (ox, oy))
    return canvas


def build_new_enemies() -> Dict[str, str]:
    print("[2/3] Slicing & chroma-keying 10 new 128x128 regional enemies...")
    UNITS_DIR.mkdir(parents=True, exist_ok=True)

    sheet_13 = Image.open(PAINTED_DIR / "sheet_region_enemies_1_3.jpg").convert("RGB")
    grid_13 = split_grid(sheet_13, 3, 2, margin=2)

    sheet_45 = Image.open(PAINTED_DIR / "volcanic_enemies_sprite_sheet.jpg").convert("RGB")
    grid_45 = split_grid(sheet_45, 2, 2, margin=2)

    # (enemy_id, raw_cell, has_glow, preserve_crimson, is_flyer, fill_ratio)
    specs: List[Tuple[str, Image.Image, bool, bool, bool, float]] = [
        ("forest_troll", grid_13[0][0], False, False, False, 0.88),
        ("goblin_sapper", grid_13[0][1], True, False, False, 0.84),
        ("bog_stalker", grid_13[0][2], False, False, False, 0.85),
        ("plague_toad", grid_13[1][0], False, True, False, 0.86),
        ("frost_yeti", grid_13[1][1], False, False, False, 0.90),
        ("ice_banshee", grid_13[1][2], True, False, True, 0.88),
        ("magma_hound", grid_45[0][0], True, True, False, 0.88),
        ("ember_brute", grid_45[0][1], False, True, False, 0.91),
        ("obsidian_knight", grid_45[1][0], False, True, False, 0.89),
        ("void_drake", grid_45[1][1], False, True, True, 0.92),
    ]

    manifest_entries: Dict[str, str] = {}
    for eid, cell, has_glow, preserve_crimson, is_flyer, fill_ratio in specs:
        extracted = extract_from_magenta(
            cell,
            has_glow=has_glow,
            preserve_crimson=preserve_crimson,
            glow_excess_thresh=26.0 if has_glow else 36.0,
        )
        final_img = compose_enemy(
            extracted,
            out_size=128,
            fill_ratio=fill_ratio,
            is_flyer=is_flyer,
            foot_y=116,
        )
        out_path = UNITS_DIR / f"enemy_{eid}.png"
        final_img.save(out_path, optimize=True)
        manifest_entries[f"enemy.{eid}"] = f"/assets/units/enemy_{eid}.png"

    print(f"  -> Saved {len(manifest_entries)} new regional enemies into {UNITS_DIR}")
    return manifest_entries


# =============================================================================
# 5. Paint 2 New 48x48 Projectiles (4x Supersampled -> Crisp 48x48 RGBA)
# =============================================================================

def paint_acid_flask(out_size: int = 48) -> Image.Image:
    """Glowing emerald bubbling alchemical glass vial with wooden cork & dark ink outline."""
    s = out_size * 4  # 192x192 supersampled
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((34, 48, 158, 174), fill=(72, 245, 78, 125))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=16))

    base = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)

    # Glass bulb (lower half filled with glowing emerald acid, upper half tinted glass)
    bulb = (42, 66, 150, 174)
    # Dark ink outer glass rim
    d.ellipse(bulb, fill=(170, 232, 195, 205), outline=INK, width=9)

    # Swirling toxic acid liquid inside bulb (lower 70%)
    liquid_mask = Image.new("L", (s, s), 0)
    lm_d = ImageDraw.Draw(liquid_mask)
    lm_d.ellipse((50, 74, 142, 166), fill=255)
    # Clip top of liquid with wavy meniscus
    lm_d.rectangle((0, 0, s, 108), fill=0)
    lm_d.ellipse((50, 96, 142, 120), fill=255)

    liquid_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ld = ImageDraw.Draw(liquid_layer)
    ld.rectangle((46, 94, 146, 170), fill=(40, 215, 62, 255))
    ld.ellipse((56, 102, 136, 160), fill=(95, 248, 72, 255))
    ld.ellipse((64, 104, 126, 134), fill=(182, 255, 118, 245))
    # Internal bubbles
    ld.ellipse((74, 132, 90, 148), fill=(215, 255, 175, 240))
    ld.ellipse((104, 122, 118, 136), fill=(215, 255, 175, 230))
    ld.ellipse((90, 144, 100, 154), fill=(230, 255, 200, 230))

    base.paste(liquid_layer, (0, 0), liquid_mask)

    # Re-stroke crisp bulb outline over liquid edge
    d.ellipse(bulb, outline=INK, width=9)

    # Flask glass neck & flared lip
    d.rounded_rectangle((76, 38, 116, 74), radius=8, fill=(185, 238, 206, 225), outline=INK, width=8)
    d.rounded_rectangle((68, 34, 124, 52), radius=8, fill=(205, 246, 220, 240), outline=INK, width=8)

    # Warm wooden cork stopper
    d.polygon([(80, 16), (112, 16), (108, 40), (84, 40)], fill=(176, 118, 66, 255), outline=INK, width=7)
    d.line([(86, 24), (106, 24)], fill=(218, 162, 102, 235), width=4)

    # Specular glass sheen arcs
    d.arc((54, 78, 122, 152), start=198, end=256, fill=(242, 255, 246, 235), width=8)
    d.ellipse((60, 120, 70, 132), fill=(245, 255, 248, 220))

    # Floating glowing fume droplets near neck
    for bx, by, br in [(136, 40, 9), (148, 56, 6), (52, 46, 7)]:
        d.ellipse((bx - br, by - br, bx + br, by + br), fill=(118, 255, 86, 245), outline=INK, width=4)

    # Slight heroic toss tilt (-22 deg)
    comp = Image.alpha_composite(glow, base).rotate(-22, resample=Image.Resampling.BICUBIC, expand=False)
    return comp.resize((out_size, out_size), Image.Resampling.LANCZOS)


def paint_sun_beam(out_size: int = 48) -> Image.Image:
    """Radiant golden solar lance bolt (pointing right +X) with white-hot core & sparkles."""
    s = out_size * 4  # 192x192 supersampled
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((14, 52, 180, 140), fill=(255, 192, 42, 165))
    gd.ellipse((52, 64, 174, 128), fill=(255, 235, 120, 185))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=14))

    layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # Outer golden solar lance silhouette (pointing +X)
    outer_pts = [
        (178, 96),   # sharp lance tip
        (134, 62),   # upper spear barb
        (114, 76),
        (16, 96),    # trailing sun tail
        (114, 116),
        (134, 130),  # lower spear barb
    ]
    d.polygon(outer_pts, fill=(255, 184, 34, 255), outline=(104, 52, 10, 255), width=8)

    # Mid bright solar gold core
    mid_pts = [
        (166, 96),
        (132, 72),
        (116, 82),
        (36, 96),
        (116, 110),
        (132, 120),
    ]
    d.polygon(mid_pts, fill=(255, 232, 92, 255))

    # White-hot radiant spear heart
    hot_pts = [
        (154, 96),
        (128, 82),
        (68, 96),
        (128, 110),
    ]
    d.polygon(hot_pts, fill=(255, 254, 235, 255))

    # Trailing solar sparks
    for sx, sy, sr in [(46, 66, 10), (34, 124, 9), (74, 58, 7), (78, 134, 7)]:
        pts = [
            (sx, sy - sr),
            (sx + sr * 0.35, sy - sr * 0.35),
            (sx + sr, sy),
            (sx + sr * 0.35, sy + sr * 0.35),
            (sx, sy + sr),
            (sx - sr * 0.35, sy + sr * 0.35),
            (sx - sr, sy),
            (sx - sr * 0.35, sy - sr * 0.35),
        ]
        d.polygon(pts, fill=(255, 245, 160, 255), outline=(120, 62, 12, 220), width=3)

    comp = Image.alpha_composite(glow, layer)
    return comp.resize((out_size, out_size), Image.Resampling.LANCZOS)


def build_new_projectiles() -> Dict[str, str]:
    print("[3/3] Painting 2 new 48x48 projectiles...")
    PROJ_DIR.mkdir(parents=True, exist_ok=True)
    acid = paint_acid_flask(48)
    sun = paint_sun_beam(48)
    acid.save(PROJ_DIR / "acid_flask.png", optimize=True)
    sun.save(PROJ_DIR / "sun_beam.png", optimize=True)
    print(f"  -> Saved acid_flask.png & sun_beam.png into {PROJ_DIR}")
    return {
        "proj.acid_flask": "/assets/projectiles/acid_flask.png",
        "proj.sun_beam": "/assets/projectiles/sun_beam.png",
    }


# =============================================================================
# 6. Manifest Update & Dark-Checkerboard QA Contact Sheets
# =============================================================================

def update_manifest(new_entries: Dict[str, str]) -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    spritesheets = manifest.pop("spritesheets", None)
    for k, v in new_entries.items():
        manifest[k] = v
    if spritesheets is not None:
        manifest["spritesheets"] = spritesheets
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Updated {MANIFEST_PATH} (+{len(new_entries)} keys, total top-level image keys = {len(manifest) - (1 if spritesheets is not None else 0)})")


def make_checkerboard(w: int, h: int, tile: int = 16) -> Image.Image:
    yy, xx = np.mgrid[0:h, 0:w]
    parity = ((xx // tile) + (yy // tile)) % 2
    c0 = np.array([34, 38, 46, 255], dtype=np.uint8)
    c1 = np.array([50, 56, 68, 255], dtype=np.uint8)
    arr = np.where(parity[:, :, None] == 0, c0, c1)
    return Image.fromarray(arr, mode="RGBA")


def build_qa_sheets(scratch_dir: Path) -> None:
    scratch_dir.mkdir(parents=True, exist_ok=True)

    # Sheet 1: All 20 new towers (5 cols x 4 rows) over dark checkerboard
    lines = ["frost", "tesla", "alchemist", "sun"]
    tiers = ["1", "2", "3", "4a", "4b"]
    cell = 192
    pad = 12
    w = len(tiers) * (cell + pad) + pad
    h = len(lines) * (cell + pad + 18) + pad
    sheet_t = make_checkerboard(w, h)
    draw_t = ImageDraw.Draw(sheet_t)
    for r, line in enumerate(lines):
        for c, tier in enumerate(tiers):
            tid = f"{line}_{tier}"
            im = Image.open(TOWERS_DIR / f"{tid}.png").convert("RGBA")
            x = pad + c * (cell + pad)
            y = pad + r * (cell + pad + 18)
            sheet_t.alpha_composite(im, (x, y))
            draw_t.text((x + 6, y + cell + 2), tid, fill=(240, 240, 240, 255))
    sheet_t.save(scratch_dir / "qa_new_towers_20.png")

    # Sheet 2: All 10 new regional enemies + 2 projectiles over dark checkerboard
    enemies = [
        "forest_troll", "goblin_sapper", "bog_stalker", "plague_toad", "frost_yeti",
        "ice_banshee", "magma_hound", "ember_brute", "obsidian_knight", "void_drake",
    ]
    ecell = 128
    cols = 5
    rows = 3
    ew = cols * (ecell + pad) + pad
    eh = rows * (ecell + pad + 18) + pad
    sheet_e = make_checkerboard(ew, eh)
    draw_e = ImageDraw.Draw(sheet_e)
    for idx, eid in enumerate(enemies):
        r, c = divmod(idx, cols)
        im = Image.open(UNITS_DIR / f"enemy_{eid}.png").convert("RGBA")
        x = pad + c * (ecell + pad)
        y = pad + r * (ecell + pad + 18)
        sheet_e.alpha_composite(im, (x, y))
        draw_e.text((x + 4, y + ecell + 2), eid, fill=(240, 240, 240, 255))

    # Row 3: Projectiles at 1x and 2x zoom so we inspect every pixel clearly
    for idx, pname in enumerate(["acid_flask", "sun_beam"]):
        im = Image.open(PROJ_DIR / f"{pname}.png").convert("RGBA")
        im2x = im.resize((96, 96), Image.Resampling.NEAREST)
        x = pad + idx * (ecell + pad)
        y = pad + 2 * (ecell + pad + 18)
        sheet_e.alpha_composite(im2x, (x + 16, y + 16))
        draw_e.text((x + 4, y + ecell + 2), f"{pname} (2x)", fill=(240, 240, 240, 255))

    sheet_e.save(scratch_dir / "qa_new_enemies_and_proj.png")
    print(f"Saved QA contact sheets to {scratch_dir}")


def verify_all_assets() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    missing: List[str] = []
    image_keys = 0
    for k, v in manifest.items():
        if k == "spritesheets":
            for sk, sv in v.items():
                p = ROOT_DIR / "apps" / "client" / "public" / sv["url"].lstrip("/")
                if not p.exists() or p.stat().st_size == 0:
                    missing.append(f"spritesheet:{sk} -> {p}")
        else:
            image_keys += 1
            p = ROOT_DIR / "apps" / "client" / "public" / v.lstrip("/")
            if not p.exists() or p.stat().st_size == 0:
                missing.append(f"{k} -> {p}")
    total_bytes = sum(f.stat().st_size for f in ASSETS_DIR.rglob("*") if f.is_file())
    print(f"Verification: {image_keys} image keys, {len(manifest.get('spritesheets', {}))} spritesheets, missing={len(missing)}")
    print(f"Total apps/client/public/assets size: {total_bytes / (1024 * 1024):.2f} MB ({total_bytes:,} bytes)")
    if missing:
        raise RuntimeError(f"Missing assets: {missing}")

    # Residual neon-magenta audit across all 30 new sliced sprites
    check_files = [
        TOWERS_DIR / f"{l}_{t}.png"
        for l in ["frost", "tesla", "alchemist", "sun"]
        for t in ["1", "2", "3", "4a", "4b"]
    ] + [
        UNITS_DIR / f"enemy_{e}.png"
        for e in [
            "forest_troll", "goblin_sapper", "bog_stalker", "plague_toad", "frost_yeti",
            "ice_banshee", "magma_hound", "ember_brute", "obsidian_knight", "void_drake",
        ]
    ]
    magenta_hits = []
    for f in check_files:
        a = np.array(Image.open(f).convert("RGBA"))
        r, g, b, al = a[:, :, 0].astype(int), a[:, :, 1].astype(int), a[:, :, 2].astype(int), a[:, :, 3]
        # Pure neon-magenta check (excludes natural purple/violet/crimson)
        neon_m = (al > 35) & (r > 195) & (b > 195) & (g < 85) & (np.abs(r - b) < 35)
        cnt = int(np.count_nonzero(neon_m))
        if cnt > 0:
            magenta_hits.append((f.name, cnt))
    print(f"Residual neon-magenta audit across 30 sliced sprites: {magenta_hits if magenta_hits else '0 pixels (CLEAN!)'}")


def main() -> None:
    entries: Dict[str, str] = {}
    entries.update(build_new_towers())
    entries.update(build_new_enemies())
    entries.update(build_new_projectiles())
    update_manifest(entries)
    verify_all_assets()

    scratch_dir = Path(r"C:\Users\Nguyen thai tuan\.gemini\antigravity\brain\22d78420-dc12-4b09-a66b-cfd55985797c\scratch")
    build_qa_sheets(scratch_dir)


if __name__ == "__main__":
    main()
