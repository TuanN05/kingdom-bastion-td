#!/usr/bin/env python3
"""
Kingdom Bastion TD — Stylized Medieval Fantasy 2D Art & Audio Asset Generator
Generates cohesive Kingdom Rush / Tiny Swords inspired 2D top-down 3/4 sprites,
biome maps, UI splash art, projectiles, icons, and rich medieval fantasy WAV audio.

Strict output scope: apps/client/public/assets/**
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import struct
import wave
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy import signal

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"

INK = (34, 24, 22, 255)
INK_DARK = (22, 18, 28, 255)
SHADOW_COLOR = (18, 14, 24, 95)


# =============================================================================
# Core Drawing & Painterly Styling Utilities
# =============================================================================

def clamp(v: float, lo: float = 0.0, hi: float = 255.0) -> int:
    return int(max(lo, min(hi, round(v))))


def shade_color(rgb: Tuple[int, ...], factor: float, alpha: Optional[int] = None) -> Tuple[int, int, int, int]:
    r, g, b = rgb[0], rgb[1], rgb[2]
    a = alpha if alpha is not None else (rgb[3] if len(rgb) > 3 else 255)
    return (clamp(r * factor), clamp(g * factor), clamp(b * factor), a)


def blend_color(c1: Tuple[int, ...], c2: Tuple[int, ...], t: float, alpha: int = 255) -> Tuple[int, int, int, int]:
    return (
        clamp(c1[0] * (1 - t) + c2[0] * t),
        clamp(c1[1] * (1 - t) + c2[1] * t),
        clamp(c1[2] * (1 - t) + c2[2] * t),
        alpha,
    )


def fbm_noise(h: int, w: int, seed: int = 42, octaves: Tuple[int, ...] = (8, 16, 32, 64)) -> np.ndarray:
    """Fast multi-octave smooth value noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    weight_sum = 0.0
    weight = 1.0
    for scale in octaves:
        gh = max(2, h // scale + 2)
        gw = max(2, w // scale + 2)
        grid = rng.random((gh, gw), dtype=np.float32)
        up = cv2.resize(grid, (w, h), interpolation=cv2.INTER_CUBIC)
        acc += up * weight
        weight_sum += weight
        weight *= 0.52
    acc /= max(weight_sum, 1e-6)
    acc = (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)
    return acc


def apply_sprite_polish(
    hi_img: Image.Image,
    target_size: Tuple[int, int],
    outline_px: int = 4,
    outline_color: Tuple[int, int, int, int] = INK,
    add_rim_light: bool = True,
    add_shadow: bool = True,
    shadow_box: Optional[Tuple[float, float, float, float]] = None,
    texture_strength: float = 0.05,
    seed: int = 7,
) -> Image.Image:
    """
    Applies crisp outer ink silhouette stroke, subtle painterly grain, top-left rim highlight,
    ground contact shadow, and LANCZOS supersampled downscaling to target_size.
    """
    w, h = hi_img.size
    arr = np.array(hi_img, dtype=np.uint8)
    alpha = arr[:, :, 3]

    # Subtle painterly grain inside opaque pixels
    if texture_strength > 0:
        noise = fbm_noise(h, w, seed=seed, octaves=(6, 14, 28))
        delta = (noise - 0.5) * 255.0 * texture_strength
        rgb = arr[:, :, :3].astype(np.float32)
        mask = (alpha > 20).astype(np.float32)[:, :, None]
        rgb = np.clip(rgb + delta[:, :, None] * mask, 0, 255)
        arr[:, :, :3] = rgb.astype(np.uint8)

    # Top-left warm rim highlight inside upper-left boundary
    if add_rim_light:
        a_f = (alpha > 128).astype(np.float32)
        shifted = np.zeros_like(a_f)
        off = max(2, w // 96)
        shifted[off:, off:] = a_f[:-off, :-off]
        rim = np.clip(a_f - shifted, 0, 1)
        rim = cv2.GaussianBlur(rim, (0, 0), sigmaX=max(1.0, w / 220.0)) * a_f
        rgb = arr[:, :, :3].astype(np.float32)
        warm = np.array([255.0, 244.0, 210.0], dtype=np.float32)
        rim_s = (rim * 0.28)[:, :, None]
        rgb = rgb * (1.0 - rim_s) + warm * rim_s
        arr[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)

    fg = Image.fromarray(arr, mode="RGBA")

    # Outer silhouette ink stroke via morphological dilation on alpha
    if outline_px > 0:
        k = outline_px * 2 + 1
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
        dilated = cv2.dilate(alpha, kernel, iterations=1)
        dilated = cv2.GaussianBlur(dilated, (3, 3), 0.7)
        stroke_arr = np.zeros((h, w, 4), dtype=np.uint8)
        stroke_arr[:, :, 0] = outline_color[0]
        stroke_arr[:, :, 1] = outline_color[1]
        stroke_arr[:, :, 2] = outline_color[2]
        stroke_arr[:, :, 3] = np.clip(dilated.astype(np.float32) * (outline_color[3] / 255.0), 0, 255).astype(np.uint8)
        stroke_img = Image.fromarray(stroke_arr, mode="RGBA")
        composed = Image.alpha_composite(stroke_img, fg)
    else:
        composed = fg

    # Soft elliptical ground contact shadow
    if add_shadow:
        sh_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh_layer)
        if shadow_box is None:
            shadow_box = (w * 0.16, h * 0.73, w * 0.84, h * 0.93)
        sd.ellipse(shadow_box, fill=SHADOW_COLOR)
        sh_layer = sh_layer.filter(ImageFilter.GaussianBlur(radius=max(3, w // 42)))
        composed = Image.alpha_composite(sh_layer, composed)

    out = composed.resize(target_size, Image.Resampling.LANCZOS)
    return out


def draw_shaded_poly(
    draw: ImageDraw.ImageDraw,
    pts: Sequence[Tuple[float, float]],
    base_color: Tuple[int, ...],
    outline: Tuple[int, int, int, int] = INK,
    width: int = 5,
    highlight_shift: Tuple[float, float] = (-4, -4),
):
    draw.polygon(pts, fill=shade_color(base_color, 1.0))
    if width > 0:
        draw.line(list(pts) + [pts[0]], fill=outline, width=width, joint="curve")


def draw_cylinder(
    img: Image.Image,
    cx: float,
    top_y: float,
    bot_y: float,
    rx: float,
    ry: float,
    base_rgb: Tuple[int, int, int],
    outline_w: int = 5,
    stone_bricks: bool = False,
    wood_planks: bool = False,
    seed: int = 1,
):
    """Draws a 3/4 top-down shaded cylinder (tower body, turret, pillar)."""
    d = ImageDraw.Draw(img)
    steps = 28
    # Horizontal shading bands from left (lit) to right (shaded)
    for i in range(steps):
        t0 = i / steps
        t1 = (i + 1) / steps
        x0 = cx - rx + t0 * (2 * rx)
        x1 = cx - rx + t1 * (2 * rx)
        # Directional light from top-left (~t=0.25)
        light = 1.18 - 0.56 * abs(t0 - 0.28) ** 1.15
        col = shade_color(base_rgb, light)
        # Compute ellipse bottom/top offsets
        u0 = (t0 - 0.5) * 2
        u1 = (t1 - 0.5) * 2
        dy0 = ry * math.sqrt(max(0.0, 1.0 - u0 * u0))
        dy1 = ry * math.sqrt(max(0.0, 1.0 - u1 * u1))
        poly = [(x0, top_y), (x1, top_y), (x1, bot_y + dy1), (x0, bot_y + dy0)]
        d.polygon(poly, fill=col)

    # Optional stone brick masonry seams
    if stone_bricks:
        rng = random.Random(seed)
        rows = max(3, int((bot_y - top_y) / 28))
        for r in range(1, rows):
            y = top_y + (bot_y - top_y) * (r / rows)
            pts = []
            for k in range(13):
                ang = math.pi * (k / 12.0)
                px = cx - math.cos(ang) * (rx - 2)
                py = y + math.sin(ang) * ry * 0.72
                pts.append((px, py))
            d.line(pts, fill=shade_color(base_rgb, 0.55), width=max(2, outline_w // 2))
            # Vertical joints
            cols = 4
            offset = 0.5 if (r % 2 == 1) else 0.0
            for c in range(cols):
                frac = (c + 0.5 + offset) / cols
                if 0.08 < frac < 0.92:
                    ang = math.pi * frac
                    vx = cx - math.cos(ang) * (rx - 4)
                    vy0 = y - (bot_y - top_y) / rows + math.sin(ang) * ry * 0.72
                    vy1 = y + math.sin(ang) * ry * 0.72
                    if rng.random() < 0.85:
                        d.line([(vx, vy0), (vx, vy1)], fill=shade_color(base_rgb, 0.58), width=max(2, outline_w // 2))

    # Optional vertical timber planks
    if wood_planks:
        planks = 6
        for p in range(1, planks):
            frac = p / planks
            ang = math.pi * frac
            vx = cx - math.cos(ang) * (rx - 2)
            vy_b = bot_y + math.sin(ang) * ry
            d.line([(vx, top_y), (vx, vy_b)], fill=shade_color(base_rgb, 0.52), width=max(2, outline_w // 2))

    # Top ellipse cap
    d.ellipse((cx - rx, top_y - ry, cx + rx, top_y + ry), fill=shade_color(base_rgb, 1.12), outline=INK, width=outline_w)
    # Side and bottom arc outlines
    d.line([(cx - rx, top_y), (cx - rx, bot_y)], fill=INK, width=outline_w)
    d.line([(cx + rx, top_y), (cx + rx, bot_y)], fill=INK, width=outline_w)
    d.arc((cx - rx, bot_y - ry, cx + rx, bot_y + ry), start=0, end=180, fill=INK, width=outline_w)


def draw_glow(img: Image.Image, cx: float, cy: float, radius: float, color: Tuple[int, int, int], strength: float = 0.75):
    """Adds a soft radial additive-like glow halo."""
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for step, mult, a_mult in [(1.0, 1.0, 0.22), (0.68, 1.15, 0.42), (0.36, 1.35, 0.72)]:
        r = radius * step
        c = (
            clamp(color[0] * mult),
            clamp(color[1] * mult),
            clamp(color[2] * mult),
            clamp(255 * strength * a_mult),
        )
        gd.ellipse((cx - r, cy - r, cx + r, cy + r), fill=c)
    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(4, radius * 0.25)))
    img.alpha_composite(glow)


def draw_pennant(
    draw: ImageDraw.ImageDraw,
    x: float,
    y_top: float,
    pole_h: float,
    flag_w: float,
    flag_h: float,
    color: Tuple[int, int, int],
    trim: Tuple[int, int, int] = (242, 206, 98),
    direction: int = 1,
):
    """Draws a crisp medieval flagpole + swallowtail pennant."""
    draw.line([(x, y_top), (x, y_top + pole_h)], fill=(78, 56, 42, 255), width=6)
    draw.ellipse((x - 6, y_top - 6, x + 6, y_top + 6), fill=shade_color(trim, 1.0), outline=INK, width=3)
    pts = [
        (x + 2 * direction, y_top + 4),
        (x + flag_w * direction, y_top + flag_h * 0.32),
        (x + flag_w * 0.74 * direction, y_top + flag_h * 0.55),
        (x + flag_w * 0.94 * direction, y_top + flag_h * 0.85),
        (x + 2 * direction, y_top + flag_h),
    ]
    draw.polygon(pts, fill=shade_color(color, 1.0), outline=INK)
    draw.line(pts + [pts[0]], fill=INK, width=4)
    # Trim stripe
    draw.line(
        [(x + 6 * direction, y_top + flag_h * 0.52), (x + flag_w * 0.66 * direction, y_top + flag_h * 0.52)],
        fill=shade_color(trim, 1.05),
        width=5,
    )


def draw_crenellations(
    draw: ImageDraw.ImageDraw,
    cx: float,
    y: float,
    rx: float,
    ry: float,
    count: int,
    merlon_h: float,
    base_rgb: Tuple[int, int, int],
):
    """Draws stone merlons around the front & sides of a circular parapet."""
    for i in range(count):
        ang = math.pi * (0.05 + 0.90 * i / max(1, count - 1))
        mx = cx - math.cos(ang) * (rx * 0.92)
        my = y + math.sin(ang) * (ry * 0.88)
        mw = rx * 0.22
        light = 1.12 - 0.36 * (i / max(1, count - 1))
        box = (mx - mw, my - merlon_h, mx + mw, my + 8)
        draw.rounded_rectangle(box, radius=5, fill=shade_color(base_rgb, light), outline=INK, width=4)
        draw.line([(mx - mw + 4, my - merlon_h + 4), (mx + mw - 4, my - merlon_h + 4)], fill=shade_color(base_rgb, light * 1.18), width=4)


def draw_stone_pad(img: Image.Image, cx: float, cy: float, rx: float, ry: float, tint: Tuple[int, int, int] = (148, 144, 134)):
    """Draws a stylized mossy stone foundation pad."""
    d = ImageDraw.Draw(img)
    # Outer beveled slab
    d.ellipse((cx - rx, cy - ry + 14, cx + rx, cy + ry + 14), fill=shade_color(tint, 0.58), outline=INK, width=6)
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=shade_color(tint, 0.96), outline=INK, width=6)
    # Inner paving stone ring
    irx, iry = rx * 0.78, ry * 0.74
    d.ellipse((cx - irx, cy - iry, cx + irx, cy + iry), fill=shade_color(tint, 1.08), outline=shade_color(tint, 0.65), width=4)
    # Radial stone joints
    for k in range(8):
        ang = k * math.pi / 4.0 + 0.2
        x0 = cx + math.cos(ang) * irx * 0.35
        y0 = cy + math.sin(ang) * iry * 0.35
        x1 = cx + math.cos(ang) * rx * 0.94
        y1 = cy + math.sin(ang) * ry * 0.94
        d.line([(x0, y0), (x1, y1)], fill=shade_color(tint, 0.62), width=4)
    # Center emblem stone
    d.ellipse((cx - irx * 0.34, cy - iry * 0.34, cx + irx * 0.34, cy + iry * 0.34), fill=shade_color(tint, 1.15), outline=shade_color(tint, 0.62), width=3)


# =============================================================================
# 1. TOWER SPRITES (21 keys, 128x128 RGBA)
# =============================================================================

def make_tower_slot() -> Image.Image:
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    draw_stone_pad(img, 256, 276, 175, 112, tint=(156, 150, 136))
    d = ImageDraw.Draw(img)
    # Subtle golden build hammer / compass rune in center
    c_gold = (224, 186, 92, 210)
    d.ellipse((218, 252, 294, 300), outline=c_gold, width=6)
    d.line([(256, 244), (256, 308)], fill=c_gold, width=6)
    d.line([(210, 276), (302, 276)], fill=c_gold, width=6)
    # Tiny moss tufts around base edge
    for mx, my, mr in [(112, 315, 16), (392, 305, 18), (150, 206, 13), (362, 210, 14)]:
        d.ellipse((mx - mr, my - mr * 0.7, mx + mr, my + mr * 0.7), fill=(92, 148, 72, 235), outline=INK, width=3)
    return apply_sprite_polish(img, (128, 128), outline_px=4, shadow_box=(76, 230, 436, 405), seed=101)


def make_archer_tower(variant: str) -> Image.Image:
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if variant == "archer_1":
        # Cozy wooden watchtower with timber stilts & parapet
        draw_stone_pad(img, 256, 382, 132, 68, tint=(142, 134, 120))
        # Four timber legs
        wood = (156, 102, 58)
        for lx in (176, 336):
            d.rectangle((lx - 18, 224, lx + 18, 384), fill=shade_color(wood, 0.85), outline=INK, width=5)
        # Cross bracing
        d.line([(180, 260), (332, 366)], fill=shade_color(wood, 0.72), width=16)
        d.line([(332, 260), (180, 366)], fill=shade_color(wood, 0.78), width=16)
        d.line([(180, 260), (332, 366)], fill=INK, width=4)
        # Wooden platform & parapet
        draw_cylinder(img, 256, 178, 248, 114, 48, wood, outline_w=5, wood_planks=True, seed=11)
        # Archer hood + bow silhouette on platform
        d.ellipse((232, 136, 280, 182), fill=(72, 132, 68, 255), outline=INK, width=4)
        d.arc((258, 118, 316, 196), start=280, end=80, fill=(214, 166, 94, 255), width=8)
        draw_pennant(d, 152, 86, 110, 62, 36, (196, 56, 48))

    elif variant == "archer_2":
        # Reinforced stone-base watchtower with twin wooden hoardings & crimson banner
        draw_stone_pad(img, 256, 388, 146, 72, tint=(148, 144, 138))
        stone = (154, 150, 146)
        wood = (164, 108, 60)
        draw_cylinder(img, 256, 242, 376, 108, 48, stone, outline_w=5, stone_bricks=True, seed=12)
        draw_cylinder(img, 256, 168, 244, 122, 50, wood, outline_w=5, wood_planks=True, seed=13)
        draw_crenellations(d, 256, 174, 124, 50, 6, 30, wood)
        # Twin golden bow emblem on front
        d.arc((216, 270, 296, 344), start=210, end=330, fill=(236, 194, 88, 255), width=8)
        d.line([(256, 268), (256, 336)], fill=(236, 194, 88, 255), width=5)
        # Roof canopy posts + red tiled roof
        roof = [(134, 150), (256, 72), (378, 150), (256, 184)]
        d.polygon(roof, fill=(184, 58, 48, 255), outline=INK)
        d.line(roof + [roof[0]], fill=INK, width=6)
        d.polygon([(148, 148), (256, 82), (256, 174)], fill=(212, 76, 62, 255))
        draw_pennant(d, 256, 34, 52, 68, 36, (206, 52, 46))

    elif variant == "archer_3":
        # Fortified sharpshooter keep with slate roof, stone turret & gilded trim
        draw_stone_pad(img, 256, 392, 154, 74, tint=(142, 140, 138))
        stone = (166, 164, 160)
        draw_cylinder(img, 256, 206, 382, 116, 52, stone, outline_w=5, stone_bricks=True, seed=14)
        # Arched arrow slits
        for sx in (216, 256, 296):
            d.rounded_rectangle((sx - 8, 266, sx + 8, 320), radius=6, fill=(36, 30, 34, 255), outline=INK, width=3)
        draw_crenellations(d, 256, 212, 124, 52, 7, 34, stone)
        # Steep royal-blue/crimson armored spire roof
        pts_l = [(132, 192), (256, 64), (256, 218)]
        pts_r = [(256, 64), (380, 192), (256, 218)]
        d.polygon(pts_l, fill=(192, 62, 54, 255))
        d.polygon(pts_r, fill=(144, 42, 38, 255))
        d.line([(132, 192), (256, 64), (380, 192), (256, 218), (132, 192)], fill=INK, width=6)
        # Gold roof trim
        d.line([(138, 192), (256, 216), (374, 192)], fill=(242, 202, 92, 255), width=8)
        draw_pennant(d, 256, 26, 48, 76, 38, (216, 54, 46))

    elif variant == "archer_4a":
        # Marksman — ornate crimson-gold sniper bastion with giant mounted ballista/longbow & eagle crest
        draw_stone_pad(img, 256, 396, 162, 76, tint=(154, 148, 142))
        stone = (182, 178, 172)
        draw_cylinder(img, 256, 214, 388, 122, 54, stone, outline_w=5, stone_bricks=True, seed=15)
        # Gold bands
        d.arc((134, 272, 378, 372), start=12, end=168, fill=(238, 196, 84, 255), width=12)
        draw_crenellations(d, 256, 218, 130, 54, 7, 34, (196, 192, 186))
        # Crimson-gold pavilion roof
        d.polygon([(128, 186), (256, 84), (256, 212)], fill=(214, 54, 48, 255))
        d.polygon([(256, 84), (384, 186), (256, 212)], fill=(156, 34, 34, 255))
        d.line([(128, 186), (256, 84), (384, 186), (256, 212), (128, 186)], fill=INK, width=6)
        # Mounted golden sniper crossbow / scope crest at top
        d.line([(174, 132), (338, 132)], fill=(246, 208, 92, 255), width=14)
        d.line([(174, 132), (338, 132)], fill=INK, width=4)
        d.line([(256, 62), (256, 172)], fill=(236, 188, 76, 255), width=14)
        # Glowing sniper target lens
        draw_glow(img, 256, 74, 34, (255, 196, 72), 0.7)
        d.ellipse((238, 56, 274, 92), fill=(255, 226, 112, 255), outline=INK, width=4)
        draw_pennant(d, 138, 86, 108, 62, 32, (220, 48, 42))
        draw_pennant(d, 374, 86, 108, 62, 32, (220, 48, 42), direction=-1)

    elif variant == "archer_4b":
        # Venom Ranger — elven living-wood tree tower wrapped in vines & glowing emerald toxin cauldron
        draw_stone_pad(img, 256, 396, 160, 74, tint=(118, 134, 112))
        bark = (118, 82, 54)
        draw_cylinder(img, 256, 208, 386, 112, 50, bark, outline_w=5, wood_planks=True, seed=16)
        # Lush emerald leafy canopy around parapet
        leaf_blobs = [
            (156, 196, 56, (56, 146, 68)),
            (256, 178, 66, (68, 168, 76)),
            (356, 196, 56, (44, 124, 58)),
            (196, 146, 54, (78, 184, 82)),
            (316, 146, 54, (52, 142, 64)),
            (256, 118, 62, (88, 196, 86)),
        ]
        for lx, ly, lr, lc in leaf_blobs:
            d.ellipse((lx - lr, ly - lr * 0.85, lx + lr, ly + lr * 0.85), fill=shade_color(lc, 1.0), outline=INK, width=5)
        # Winding green vines on trunk
        d.line([(164, 360), (222, 316), (294, 286), (344, 240)], fill=(64, 176, 78, 255), width=14)
        # Glowing venom vials / cauldron
        draw_glow(img, 256, 268, 56, (94, 255, 84), 0.72)
        d.ellipse((224, 242, 288, 296), fill=(76, 232, 74, 255), outline=INK, width=5)
        d.ellipse((238, 252, 260, 270), fill=(198, 255, 164, 255))
        draw_pennant(d, 256, 32, 66, 74, 36, (48, 176, 74), trim=(178, 255, 112))

    return apply_sprite_polish(img, (128, 128), outline_px=4, shadow_box=(76, 340, 436, 468), seed=200 + hash(variant) % 97)


def make_barracks_tower(variant: str) -> Image.Image:
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if variant == "barracks_1":
        # Cozy medieval timber & thatch garrison hall with arched door & shield
        draw_stone_pad(img, 256, 386, 152, 72, tint=(142, 138, 126))
        # Hall body
        d.rounded_rectangle((146, 224, 366, 380), radius=14, fill=(184, 154, 114, 255), outline=INK, width=6)
        # Timber framing
        for tx in (146, 214, 298, 366):
            d.line([(tx, 224), (tx, 380)], fill=(116, 74, 44, 255), width=10)
        # Arched doorway
        d.chord((214, 286, 298, 392), start=180, end=360, fill=(68, 44, 30, 255), outline=INK, width=5)
        d.rectangle((214, 336, 298, 380), fill=(68, 44, 30, 255), outline=INK, width=5)
        # Pitched blue-slate / warm thatch roof
        d.polygon([(118, 236), (256, 124), (394, 236)], fill=(62, 116, 178, 255), outline=INK)
        d.polygon([(118, 236), (256, 124), (256, 236)], fill=(78, 138, 204, 255))
        d.line([(118, 236), (256, 124), (394, 236), (118, 236)], fill=INK, width=6)
        # Shield emblem above door
        d.polygon([(236, 238), (276, 238), (276, 266), (256, 286), (236, 266)], fill=(58, 118, 198, 255), outline=INK)
        d.line([(256, 240), (256, 280)], fill=(238, 206, 98, 255), width=5)

    elif variant == "barracks_2":
        # Stone guardhouse with royal-blue banners & iron gate
        draw_stone_pad(img, 256, 390, 158, 74, tint=(148, 146, 142))
        stone = (158, 160, 166)
        d.rounded_rectangle((140, 206, 372, 384), radius=14, fill=shade_color(stone, 0.96), outline=INK, width=6)
        # Right shadow face
        d.rectangle((288, 210, 368, 380), fill=shade_color(stone, 0.78))
        # Masonry lines
        for y in (252, 298, 344):
            d.line([(144, y), (368, y)], fill=shade_color(stone, 0.62), width=3)
        # Iron portcullis gate
        d.chord((210, 274, 302, 390), start=180, end=360, fill=(44, 46, 56, 255), outline=INK, width=5)
        d.rectangle((210, 326, 302, 384), fill=(44, 46, 56, 255), outline=INK, width=5)
        for gx in (228, 248, 268, 284):
            d.line([(gx, 284), (gx, 384)], fill=(128, 134, 146, 255), width=4)
        # Battlements + royal blue pitched roof
        for mx in range(146, 356, 44):
            d.rectangle((mx, 178, mx + 28, 212), fill=shade_color(stone, 1.08), outline=INK, width=4)
        d.polygon([(148, 184), (256, 96), (364, 184)], fill=(48, 108, 188, 255), outline=INK)
        d.line([(148, 184), (256, 96), (364, 184), (148, 184)], fill=INK, width=6)
        draw_pennant(d, 256, 46, 56, 70, 34, (44, 114, 204))

    elif variant == "barracks_3":
        # Fortified knight keep with twin flanking turrets & silver shield crest
        draw_stone_pad(img, 256, 394, 166, 76, tint=(144, 146, 152))
        stone = (172, 176, 184)
        # Central keep
        d.rectangle((172, 196, 340, 384), fill=shade_color(stone, 0.96), outline=INK, width=6)
        # Left & right turrets
        draw_cylinder(img, 156, 164, 378, 46, 22, stone, outline_w=5, stone_bricks=True, seed=21)
        draw_cylinder(img, 356, 164, 378, 46, 22, shade_color(stone, 0.88)[:3], outline_w=5, stone_bricks=True, seed=22)
        # Turret blue cone roofs
        for tx in (156, 356):
            d.polygon([(tx - 54, 168), (tx, 86), (tx + 54, 168)], fill=(46, 106, 192, 255), outline=INK)
            d.line([(tx - 54, 168), (tx, 86), (tx + 54, 168), (tx - 54, 168)], fill=INK, width=5)
        # Heavy arched gate
        d.chord((210, 272, 302, 390), start=180, end=360, fill=(38, 42, 54, 255), outline=INK, width=5)
        d.rectangle((210, 326, 302, 384), fill=(38, 42, 54, 255), outline=INK, width=5)
        # Crossed swords + shield crest
        d.line([(216, 206), (296, 264)], fill=(214, 224, 236, 255), width=10)
        d.line([(296, 206), (216, 264)], fill=(214, 224, 236, 255), width=10)
        d.polygon([(234, 208), (278, 208), (278, 244), (256, 266), (234, 244)], fill=(48, 114, 206, 255), outline=INK)
        draw_pennant(d, 156, 44, 48, 52, 26, (44, 116, 212))
        draw_pennant(d, 356, 44, 48, 52, 26, (44, 116, 212), direction=-1)

    elif variant == "barracks_4a":
        # Paladin Keep — white marble & radiant gold cathedral fortress with winged sun cross
        draw_stone_pad(img, 256, 398, 168, 78, tint=(192, 188, 178))
        marble = (228, 224, 216)
        gold = (242, 198, 78)
        d.rectangle((164, 192, 348, 386), fill=shade_color(marble, 0.98), outline=INK, width=6)
        draw_cylinder(img, 148, 154, 382, 48, 24, marble, outline_w=5, stone_bricks=True, seed=24)
        draw_cylinder(img, 364, 154, 382, 48, 24, shade_color(marble, 0.90)[:3], outline_w=5, stone_bricks=True, seed=25)
        # Golden domes on turrets & tall central spire
        for tx in (148, 364):
            d.polygon([(tx - 54, 158), (tx, 84), (tx + 54, 158)], fill=shade_color(gold, 1.0), outline=INK)
            d.line([(tx - 54, 158), (tx, 84), (tx + 54, 158), (tx - 54, 158)], fill=INK, width=5)
        d.polygon([(192, 196), (256, 62), (320, 196)], fill=(66, 134, 224, 255), outline=INK)
        d.line([(192, 196), (256, 62), (320, 196), (192, 196)], fill=INK, width=6)
        # Radiant golden sun-cross
        draw_glow(img, 256, 128, 68, (255, 224, 112), 0.72)
        d.rectangle((246, 34, 266, 134), fill=shade_color(gold, 1.08), outline=INK, width=4)
        d.rectangle((222, 58, 290, 78), fill=shade_color(gold, 1.08), outline=INK, width=4)
        # Golden arched gate
        d.chord((212, 274, 300, 390), start=180, end=360, fill=(236, 192, 76, 255), outline=INK, width=5)
        d.rectangle((212, 326, 300, 386), fill=(196, 148, 48, 255), outline=INK, width=5)
        d.line([(256, 278), (256, 386)], fill=INK, width=5)

    elif variant == "barracks_4b":
        # Shadow Guild — dark indigo-slate rogue sanctum with crimson curved eaves & violet lanterns
        draw_stone_pad(img, 256, 398, 166, 76, tint=(86, 82, 98))
        slate = (78, 74, 96)
        d.rounded_rectangle((146, 212, 366, 386), radius=12, fill=shade_color(slate, 1.0), outline=INK, width=6)
        d.rectangle((290, 216, 362, 382), fill=shade_color(slate, 0.76))
        # Dark curved pagoda-style rogue roof with crimson trim
        roof1 = [(96, 224), (168, 164), (256, 148), (344, 164), (416, 224), (256, 240)]
        d.polygon(roof1, fill=(58, 48, 78, 255), outline=INK)
        d.line(roof1 + [roof1[0]], fill=INK, width=6)
        d.line([(106, 224), (256, 238), (406, 224)], fill=(198, 46, 72, 255), width=8)
        roof2 = [(146, 158), (256, 72), (366, 158), (256, 174)]
        d.polygon(roof2, fill=(72, 56, 98, 255), outline=INK)
        d.line(roof2 + [roof2[0]], fill=INK, width=6)
        # Shadowy doorway + crossed crimson daggers
        d.chord((212, 286, 300, 392), start=180, end=360, fill=(24, 18, 34, 255), outline=INK, width=5)
        d.rectangle((212, 336, 300, 386), fill=(24, 18, 34, 255), outline=INK, width=5)
        # Glowing violet stealth lanterns
        for lx in (176, 336):
            draw_glow(img, lx, 294, 34, (194, 86, 255), 0.75)
            d.ellipse((lx - 12, 282, lx + 12, 306), fill=(224, 146, 255, 255), outline=INK, width=3)
        # Crossed assassin blades crest
        d.line([(216, 118), (296, 186)], fill=(218, 224, 238, 255), width=9)
        d.line([(296, 118), (216, 186)], fill=(218, 224, 238, 255), width=9)

    return apply_sprite_polish(img, (128, 128), outline_px=4, shadow_box=(72, 342, 440, 470), seed=300 + hash(variant) % 97)


def make_mage_tower(variant: str) -> Image.Image:
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if variant == "mage_1":
        # Runed stone turret with glowing azure crystal orb
        draw_stone_pad(img, 256, 390, 144, 70, tint=(142, 138, 152))
        stone = (146, 142, 162)
        draw_cylinder(img, 256, 212, 382, 92, 42, stone, outline_w=5, stone_bricks=True, seed=31)
        # Glowing rune window
        d.rounded_rectangle((242, 268, 270, 326), radius=10, fill=(76, 198, 255, 255), outline=INK, width=4)
        # Pedestal claws holding floating orb
        for ox in (202, 310):
            d.line([(ox, 206), (256 + (ox - 256) * 0.65, 136)], fill=(104, 96, 122, 255), width=14)
        draw_glow(img, 256, 126, 76, (72, 204, 255), 0.85)
        d.ellipse((212, 82, 300, 170), fill=(76, 206, 255, 255), outline=INK, width=5)
        d.ellipse((228, 96, 258, 124), fill=(216, 248, 255, 255))

    elif variant == "mage_2":
        # Taller arcane spire with violet trim & orbiting magic ring
        draw_stone_pad(img, 256, 394, 150, 72, tint=(138, 134, 156))
        stone = (142, 136, 168)
        draw_cylinder(img, 256, 196, 386, 98, 44, stone, outline_w=5, stone_bricks=True, seed=32)
        # Violet collar band
        d.arc((154, 224, 358, 304), start=10, end=170, fill=(138, 68, 212, 255), width=16)
        # Pointed arched mage window
        d.polygon([(256, 272), (274, 302), (274, 344), (238, 344), (238, 302)], fill=(122, 226, 255, 255), outline=INK)
        # Floating crystal diamond + ring
        draw_glow(img, 256, 114, 84, (148, 118, 255), 0.85)
        d.arc((166, 96, 346, 148), start=180, end=360, fill=(176, 236, 255, 230), width=8)
        crystal = [(256, 48), (298, 118), (256, 182), (214, 118)]
        d.polygon(crystal, fill=(116, 192, 255, 255), outline=INK)
        d.polygon([(256, 48), (256, 182), (214, 118)], fill=(174, 232, 255, 255))
        d.line(crystal + [crystal[0]], fill=INK, width=5)
        d.arc((166, 96, 346, 148), start=0, end=180, fill=(176, 236, 255, 240), width=8)

    elif variant == "mage_3":
        # Grand wizard tower with glowing runes, gilded spires & radiant violet crystal
        draw_stone_pad(img, 256, 396, 158, 74, tint=(134, 128, 156))
        stone = (128, 120, 162)
        draw_cylinder(img, 256, 186, 388, 106, 48, stone, outline_w=5, stone_bricks=True, seed=33)
        # Side buttress fins
        d.polygon([(142, 370), (156, 216), (186, 236), (176, 378)], fill=(104, 96, 138, 255), outline=INK)
        d.polygon([(370, 370), (356, 216), (326, 236), (336, 378)], fill=(86, 78, 118, 255), outline=INK)
        # Glowing violet runes on tower wall
        for ry in (254, 294, 334):
            d.ellipse((248, ry - 8, 264, ry + 8), fill=(214, 142, 255, 255), outline=INK, width=2)
        # Crown of gilded prongs
        for px in (188, 224, 288, 324):
            d.polygon([(px - 10, 184), (px, 126), (px + 10, 184)], fill=(238, 196, 86, 255), outline=INK)
        # Levitating radiant crystal
        draw_glow(img, 256, 102, 92, (196, 92, 255), 0.9)
        crystal = [(256, 36), (304, 104), (256, 174), (208, 104)]
        d.polygon(crystal, fill=(182, 86, 252, 255), outline=INK)
        d.polygon([(256, 36), (256, 174), (208, 104)], fill=(228, 164, 255, 255))
        d.line(crystal + [crystal[0]], fill=INK, width=5)

    elif variant == "mage_4a":
        # Arcane Spire — royal obsidian-violet & gold obelisk with twin cosmic rings & star
        draw_stone_pad(img, 256, 400, 164, 76, tint=(118, 106, 148))
        base_col = (94, 72, 136)
        draw_cylinder(img, 256, 184, 390, 106, 48, base_col, outline_w=5, stone_bricks=True, seed=34)
        # Gold filigree trim
        d.arc((148, 240, 364, 332), start=10, end=170, fill=(244, 204, 88, 255), width=12)
        d.arc((148, 310, 364, 402), start=12, end=168, fill=(244, 204, 88, 255), width=10)
        # Twin golden spire horns
        d.polygon([(164, 188), (138, 92), (196, 168)], fill=(238, 194, 82, 255), outline=INK)
        d.polygon([(348, 188), (374, 92), (316, 168)], fill=(214, 166, 66, 255), outline=INK)
        # Cosmic magenta-cyan radiant star & dual rings
        draw_glow(img, 256, 108, 104, (236, 86, 255), 0.92)
        d.ellipse((152, 74, 360, 142), outline=(108, 236, 255, 235), width=8)
        d.ellipse((188, 42, 324, 174), outline=(255, 198, 96, 230), width=7)
        # 8-point arcane star
        pts = []
        for i in range(16):
            ang = i * math.pi / 8.0 - math.pi / 2
            rad = 66 if i % 2 == 0 else 28
            pts.append((256 + math.cos(ang) * rad, 108 + math.sin(ang) * rad))
        d.polygon(pts, fill=(255, 224, 255, 255), outline=INK)
        d.ellipse((234, 86, 278, 130), fill=(255, 255, 255, 255))

    elif variant == "mage_4b":
        # Frost Sanctum — jagged glacial ice-crystal citadel with pale-blue frost aura
        draw_stone_pad(img, 256, 400, 164, 76, tint=(148, 178, 204))
        ice_base = (128, 186, 224)
        draw_cylinder(img, 256, 210, 390, 108, 48, ice_base, outline_w=5, stone_bricks=True, seed=35)
        # Jagged frost crystal spires erupting from the tower
        shards = [
            [(136, 260), (168, 118), (210, 236)],
            [(376, 260), (344, 118), (302, 236)],
            [(192, 222), (256, 38), (320, 222)],
        ]
        for idx, sh in enumerate(shards):
            col = (164, 226, 255, 255) if idx == 2 else (112, 194, 242, 255)
            d.polygon(sh, fill=col, outline=INK)
            d.line(sh + [sh[0]], fill=INK, width=5)
        # Bright facet highlight on center shard
        d.polygon([(198, 218), (256, 46), (256, 218)], fill=(214, 246, 255, 230))
        draw_glow(img, 256, 152, 92, (132, 232, 255), 0.85)
        # Glowing snowflake rune on front
        cx, cy = 256, 298
        for k in range(3):
            ang = k * math.pi / 3.0
            dx, dy = math.cos(ang) * 34, math.sin(ang) * 34
            d.line([(cx - dx, cy - dy), (cx + dx, cy + dy)], fill=(232, 252, 255, 255), width=7)

    return apply_sprite_polish(img, (128, 128), outline_px=4, shadow_box=(78, 344, 434, 470), seed=400 + hash(variant) % 97)


def make_artillery_tower(variant: str) -> Image.Image:
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if variant == "artillery_1":
        # Sturdy dwarven wooden-and-iron cannon platform
        draw_stone_pad(img, 256, 388, 156, 76, tint=(142, 134, 124))
        draw_cylinder(img, 256, 252, 372, 128, 56, (148, 98, 58), outline_w=5, wood_planks=True, seed=41)
        # Iron reinforcement rim
        d.arc((126, 246, 386, 346), start=5, end=175, fill=(92, 96, 108, 255), width=14)
        # Cannon barrel pointing upper-right 3/4
        barrel = [(192, 236), (318, 154), (350, 200), (222, 278)]
        d.polygon(barrel, fill=(76, 80, 92, 255), outline=INK)
        d.line(barrel + [barrel[0]], fill=INK, width=6)
        d.ellipse((306, 152, 358, 206), fill=(44, 46, 54, 255), outline=INK, width=5)
        # Brass band on cannon
        d.line([(236, 204), (268, 252)], fill=(214, 168, 72, 255), width=12)
        # Stack of 3 cannonballs
        for bx, by in [(178, 326), (206, 330), (192, 306)]:
            d.ellipse((bx - 16, by - 16, bx + 16, by + 16), fill=(64, 68, 78, 255), outline=INK, width=4)

    elif variant == "artillery_2":
        # Heavy stone bastion bombard with brass-banded mortar
        draw_stone_pad(img, 256, 392, 162, 78, tint=(146, 142, 138))
        stone = (138, 138, 146)
        draw_cylinder(img, 256, 224, 378, 134, 58, stone, outline_w=5, stone_bricks=True, seed=42)
        draw_crenellations(d, 256, 232, 134, 56, 6, 26, stone)
        # Heavy upturned brass-banded bombard mortar
        d.ellipse((194, 198, 318, 286), fill=(72, 76, 88, 255), outline=INK, width=6)
        d.polygon([(204, 212), (218, 118), (294, 118), (308, 212)], fill=(86, 90, 104, 255), outline=INK)
        d.line([(204, 212), (218, 118), (294, 118), (308, 212)], fill=INK, width=6)
        d.rectangle((210, 158, 302, 178), fill=(224, 178, 74, 255), outline=INK, width=4)
        d.ellipse((214, 102, 298, 136), fill=(36, 36, 44, 255), outline=(224, 178, 74, 255), width=6)

    elif variant == "artillery_3":
        # Ironclad dwarven siege fortress with twin heavy barrels & forge embers
        draw_stone_pad(img, 256, 396, 168, 80, tint=(124, 122, 126))
        iron = (106, 112, 124)
        draw_cylinder(img, 256, 210, 384, 138, 60, iron, outline_w=5, stone_bricks=True, seed=43)
        # Glowing dwarven forge furnace grate in front
        draw_glow(img, 256, 326, 48, (255, 132, 38), 0.72)
        d.rounded_rectangle((222, 298, 290, 354), radius=10, fill=(255, 148, 42, 255), outline=INK, width=5)
        for gx in (240, 256, 272):
            d.line([(gx, 298), (gx, 354)], fill=INK, width=5)
        # Twin heavy iron cannon barrels
        for dx in (-38, 38):
            cx = 256 + dx
            d.polygon([(cx - 28, 214), (cx - 22, 98), (cx + 22, 98), (cx + 28, 214)], fill=(78, 84, 96, 255), outline=INK)
            d.line([(cx - 28, 214), (cx - 22, 98), (cx + 22, 98), (cx + 28, 214)], fill=INK, width=5)
            d.rectangle((cx - 26, 144, cx + 26, 160), fill=(228, 182, 76, 255), outline=INK, width=3)
            d.ellipse((cx - 24, 86, cx + 24, 112), fill=(32, 34, 42, 255), outline=INK, width=4)

    elif variant == "artillery_4a":
        # Hellfire Mortar — obsidian & bronze volcanic howitzer with molten lava vents & fire mouth
        draw_stone_pad(img, 256, 400, 170, 80, tint=(92, 78, 76))
        obsidian = (72, 62, 68)
        draw_cylinder(img, 256, 218, 388, 138, 60, obsidian, outline_w=5, stone_bricks=True, seed=44)
        # Glowing lava cracks on base
        for pts in [[(186, 350), (214, 308), (196, 272)], [(324, 348), (298, 304), (318, 268)]]:
            d.line(pts, fill=(255, 114, 32, 255), width=8)
        # Massive bronze-armored volcanic mortar
        d.polygon([(176, 232), (194, 108), (318, 108), (336, 232)], fill=(96, 76, 72, 255), outline=INK)
        d.line([(176, 232), (194, 108), (318, 108), (336, 232)], fill=INK, width=6)
        # Spiked bronze rings
        d.rectangle((182, 162, 330, 186), fill=(214, 144, 54, 255), outline=INK, width=5)
        # Molten fiery mouth glow
        draw_glow(img, 256, 106, 86, (255, 106, 24), 0.92)
        d.ellipse((190, 88, 322, 134), fill=(255, 168, 42, 255), outline=(218, 142, 54, 255), width=8)
        d.ellipse((212, 98, 300, 124), fill=(255, 244, 156, 255))

    elif variant == "artillery_4b":
        # Tesla Coil — steampunk copper-and-brass spire with glowing electric orbs & lightning arcs
        draw_stone_pad(img, 256, 400, 166, 78, tint=(122, 128, 138))
        brass = (158, 124, 74)
        draw_cylinder(img, 256, 244, 386, 122, 54, (98, 106, 122), outline_w=5, stone_bricks=True, seed=45)
        # Copper coil rings rising up central mast
        d.rectangle((236, 108, 276, 266), fill=(186, 122, 68, 255), outline=INK, width=5)
        for cy, rx in [(238, 76), (202, 64), (168, 52), (138, 42)]:
            d.ellipse((256 - rx, cy - 16, 256 + rx, cy + 16), fill=shade_color(brass, 1.12), outline=INK, width=5)
        # Electric orb atop coil + side capacitor spheres
        draw_glow(img, 256, 88, 96, (88, 224, 255), 0.95)
        d.ellipse((214, 46, 298, 130), fill=(118, 232, 255, 255), outline=INK, width=5)
        d.ellipse((230, 62, 264, 94), fill=(236, 252, 255, 255))
        for sx in (148, 364):
            d.line([(sx, 256), (sx, 166)], fill=(176, 126, 68, 255), width=12)
            d.ellipse((sx - 20, 146, sx + 20, 186), fill=(104, 222, 255, 255), outline=INK, width=4)
        # Crackling lightning arcs
        d.line([(154, 152), (192, 114), (204, 130), (222, 92)], fill=(216, 252, 255, 255), width=6)
        d.line([(358, 152), (320, 112), (308, 128), (290, 92)], fill=(216, 252, 255, 255), width=6)

    return apply_sprite_polish(img, (128, 128), outline_px=4, shadow_box=(72, 344, 440, 472), seed=500 + hash(variant) % 97)


# =============================================================================
# 2. UNIT & HERO SPRITES (17 keys: 96x96 RGBA, Boss 160x160 RGBA)
# =============================================================================

def draw_chibi_humanoid(
    img: Image.Image,
    skin: Tuple[int, int, int],
    tunic: Tuple[int, int, int],
    accent: Tuple[int, int, int],
    cape: Optional[Tuple[int, int, int]] = None,
    helmet: str = "none",
    weapon: str = "sword",
    shield: bool = False,
    horns: bool = False,
    ears: str = "none",
    eyes: Tuple[int, int, int] = (34, 26, 24),
    glow_eyes: bool = False,
    scale: float = 1.0,
):
    """Draws a crisp 3/4 top-down Kingdom Rush / Tiny Swords heroic chibi character."""
    W = img.size[0]
    cx, cy = W * 0.5, W * 0.54
    s = (W / 384.0) * scale
    d = ImageDraw.Draw(img)

    # Flowing cape behind body
    if cape is not None:
        c_pts = [
            (cx - 54 * s, cy - 18 * s),
            (cx + 54 * s, cy - 18 * s),
            (cx + 74 * s, cy + 92 * s),
            (cx, cy + 106 * s),
            (cx - 74 * s, cy + 92 * s),
        ]
        d.polygon(c_pts, fill=shade_color(cape, 0.92), outline=INK)
        d.line(c_pts + [c_pts[0]], fill=INK, width=int(5 * s))

    # Boots / feet
    for fx in (-26 * s, 26 * s):
        d.ellipse((cx + fx - 20 * s, cy + 72 * s, cx + fx + 20 * s, cy + 104 * s), fill=(72, 50, 38, 255), outline=INK, width=int(5 * s))

    # Torso / armor tunic
    d.rounded_rectangle(
        (cx - 50 * s, cy - 12 * s, cx + 50 * s, cy + 84 * s),
        radius=int(26 * s),
        fill=shade_color(tunic, 1.0),
        outline=INK,
        width=int(6 * s),
    )
    # Chest trim / belt
    d.rectangle((cx - 48 * s, cy + 44 * s, cx + 48 * s, cy + 62 * s), fill=shade_color(accent, 0.95), outline=INK, width=int(4 * s))
    d.rectangle((cx - 12 * s, cy + 42 * s, cx + 12 * s, cy + 64 * s), fill=(242, 202, 84, 255), outline=INK, width=int(3 * s))

    # Pauldrons / shoulders
    for sx, lf in [(-52 * s, 1.08), (52 * s, 0.88)]:
        d.ellipse((cx + sx - 24 * s, cy - 12 * s, cx + sx + 24 * s, cy + 32 * s), fill=shade_color(accent, lf), outline=INK, width=int(5 * s))

    # Pointy ears (goblin / elf)
    if ears == "goblin":
        d.polygon([(cx - 54 * s, cy - 58 * s), (cx - 108 * s, cy - 78 * s), (cx - 56 * s, cy - 28 * s)], fill=shade_color(skin, 0.96), outline=INK)
        d.polygon([(cx + 54 * s, cy - 58 * s), (cx + 108 * s, cy - 78 * s), (cx + 56 * s, cy - 28 * s)], fill=shade_color(skin, 0.86), outline=INK)
    elif ears == "elf":
        d.polygon([(cx - 50 * s, cy - 56 * s), (cx - 86 * s, cy - 72 * s), (cx - 48 * s, cy - 36 * s)], fill=shade_color(skin, 0.98), outline=INK)
        d.polygon([(cx + 50 * s, cy - 56 * s), (cx + 86 * s, cy - 72 * s), (cx + 48 * s, cy - 36 * s)], fill=shade_color(skin, 0.90), outline=INK)

    # Head
    d.ellipse((cx - 56 * s, cy - 114 * s, cx + 56 * s, cy - 4 * s), fill=shade_color(skin, 1.0), outline=INK, width=int(6 * s))

    # Eyes
    for ex in (-20 * s, 20 * s):
        if glow_eyes:
            draw_glow(img, cx + ex, cy - 54 * s, 18 * s, eyes, 0.85)
            d.ellipse((cx + ex - 9 * s, cy - 62 * s, cx + ex + 9 * s, cy - 44 * s), fill=shade_color(eyes, 1.15))
        else:
            d.ellipse((cx + ex - 8 * s, cy - 62 * s, cx + ex + 8 * s, cy - 44 * s), fill=shade_color(eyes, 1.0))
            d.ellipse((cx + ex - 4 * s, cy - 60 * s, cx + ex + 1 * s, cy - 54 * s), fill=(255, 255, 255, 240))

    # Helmet / hood / hair
    if helmet == "knight":
        d.chord((cx - 60 * s, cy - 126 * s, cx + 60 * s, cy - 30 * s), start=180, end=360, fill=(192, 202, 214, 255), outline=INK, width=int(5 * s))
        d.rectangle((cx - 56 * s, cy - 82 * s, cx + 56 * s, cy - 66 * s), fill=(238, 198, 86, 255), outline=INK, width=int(4 * s))
        # Plume
        d.polygon([(cx - 12 * s, cy - 124 * s), (cx + 2 * s, cy - 166 * s), (cx + 38 * s, cy - 134 * s), (cx + 12 * s, cy - 118 * s)], fill=shade_color(accent, 1.05), outline=INK)
    elif helmet == "paladin":
        d.chord((cx - 62 * s, cy - 128 * s, cx + 62 * s, cy - 30 * s), start=180, end=360, fill=(242, 208, 92, 255), outline=INK, width=int(5 * s))
        # Winged helm crests
        d.polygon([(cx - 58 * s, cy - 86 * s), (cx - 102 * s, cy - 128 * s), (cx - 56 * s, cy - 110 * s)], fill=(246, 246, 252, 255), outline=INK)
        d.polygon([(cx + 58 * s, cy - 86 * s), (cx + 102 * s, cy - 128 * s), (cx + 56 * s, cy - 110 * s)], fill=(246, 246, 252, 255), outline=INK)
    elif helmet == "hood":
        d.polygon(
            [(cx - 66 * s, cy - 36 * s), (cx - 60 * s, cy - 108 * s), (cx, cy - 142 * s), (cx + 60 * s, cy - 108 * s), (cx + 66 * s, cy - 36 * s), (cx + 46 * s, cy - 78 * s), (cx, cy - 92 * s), (cx - 46 * s, cy - 78 * s)],
            fill=shade_color(tunic, 0.85),
            outline=INK,
        )
    elif helmet == "iron_orc":
        d.chord((cx - 62 * s, cy - 124 * s, cx + 62 * s, cy - 36 * s), start=180, end=360, fill=(84, 88, 98, 255), outline=INK, width=int(6 * s))
        d.line([(cx, cy - 122 * s), (cx, cy - 52 * s)], fill=(62, 64, 72, 255), width=int(10 * s))
    elif helmet == "crown_skull":
        d.polygon([(cx - 56 * s, cy - 92 * s), (cx - 42 * s, cy - 146 * s), (cx - 16 * s, cy - 108 * s), (cx, cy - 156 * s), (cx + 16 * s, cy - 108 * s), (cx + 42 * s, cy - 146 * s), (cx + 56 * s, cy - 92 * s)], fill=(96, 86, 126, 255), outline=INK)
    elif helmet == "shaman_mask":
        d.polygon([(cx - 44 * s, cy - 118 * s), (cx - 24 * s, cy - 162 * s), (cx - 10 * s, cy - 116 * s)], fill=(224, 68, 52, 255), outline=INK)
        d.polygon([(cx + 44 * s, cy - 118 * s), (cx + 24 * s, cy - 162 * s), (cx + 10 * s, cy - 116 * s)], fill=(242, 194, 68, 255), outline=INK)
        d.polygon([(cx - 12 * s, cy - 122 * s), (cx, cy - 170 * s), (cx + 12 * s, cy - 122 * s)], fill=(78, 198, 126, 255), outline=INK)
    elif helmet == "archer_hair":
        d.chord((cx - 60 * s, cy - 124 * s, cx + 60 * s, cy - 44 * s), start=175, end=365, fill=(234, 186, 84, 255), outline=INK, width=int(5 * s))
        d.polygon([(cx - 56 * s, cy - 86 * s), (cx - 72 * s, cy - 14 * s), (cx - 38 * s, cy - 28 * s)], fill=(224, 174, 74, 255), outline=INK)
    elif helmet == "militia_cap":
        d.chord((cx - 58 * s, cy - 120 * s, cx + 58 * s, cy - 42 * s), start=180, end=360, fill=(134, 94, 58, 255), outline=INK, width=int(5 * s))

    if horns:
        d.polygon([(cx - 54 * s, cy - 92 * s), (cx - 108 * s, cy - 148 * s), (cx - 44 * s, cy - 114 * s)], fill=(226, 214, 184, 255), outline=INK)
        d.polygon([(cx + 54 * s, cy - 92 * s), (cx + 108 * s, cy - 148 * s), (cx + 44 * s, cy - 114 * s)], fill=(226, 214, 184, 255), outline=INK)

    # Shield (left hand)
    if shield:
        sh = [
            (cx - 104 * s, cy - 10 * s),
            (cx - 44 * s, cy - 10 * s),
            (cx - 44 * s, cy + 44 * s),
            (cx - 74 * s, cy + 74 * s),
            (cx - 104 * s, cy + 44 * s),
        ]
        d.polygon(sh, fill=shade_color(accent, 1.02), outline=INK)
        d.line(sh + [sh[0]], fill=INK, width=int(5 * s))
        d.line([(cx - 74 * s, cy - 4 * s), (cx - 74 * s, cy + 62 * s)], fill=(244, 214, 108, 255), width=int(6 * s))
        d.line([(cx - 96 * s, cy + 22 * s), (cx - 52 * s, cy + 22 * s)], fill=(244, 214, 108, 255), width=int(6 * s))

    # Weapon (right hand)
    if weapon == "sword":
        d.polygon([(cx + 70 * s, cy + 22 * s), (cx + 108 * s, cy - 88 * s), (cx + 124 * s, cy - 78 * s), (cx + 88 * s, cy + 28 * s)], fill=(214, 224, 238, 255), outline=INK)
        d.line([(cx + 58 * s, cy + 16 * s), (cx + 102 * s, cy + 32 * s)], fill=(238, 194, 82, 255), width=int(12 * s))
    elif weapon == "greatsword":
        d.polygon([(cx + 66 * s, cy + 28 * s), (cx + 114 * s, cy - 118 * s), (cx + 136 * s, cy - 104 * s), (cx + 90 * s, cy + 36 * s)], fill=(232, 240, 252, 255), outline=INK)
        d.line([(cx + 54 * s, cy + 22 * s), (cx + 108 * s, cy + 40 * s)], fill=(244, 202, 82, 255), width=int(15 * s))
    elif weapon == "dagger":
        d.polygon([(cx + 64 * s, cy + 26 * s), (cx + 112 * s, cy - 26 * s), (cx + 82 * s, cy + 40 * s)], fill=(214, 222, 236, 255), outline=INK)
        d.polygon([(cx - 64 * s, cy + 26 * s), (cx - 112 * s, cy - 26 * s), (cx - 82 * s, cy + 40 * s)], fill=(214, 222, 236, 255), outline=INK)
    elif weapon == "axe":
        d.line([(cx + 76 * s, cy + 72 * s), (cx + 98 * s, cy - 84 * s)], fill=(122, 82, 48, 255), width=int(13 * s))
        d.polygon([(cx + 88 * s, cy - 88 * s), (cx + 144 * s, cy - 58 * s), (cx + 126 * s, cy - 4 * s), (cx + 84 * s, cy - 28 * s)], fill=(154, 162, 174, 255), outline=INK)
    elif weapon == "bow":
        d.arc((cx + 38 * s, cy - 86 * s, cx + 132 * s, cy + 74 * s), start=275, end=85, fill=(186, 132, 68, 255), width=int(13 * s))
        d.line([(cx + 84 * s, cy - 80 * s), (cx + 84 * s, cy + 68 * s)], fill=(234, 232, 224, 255), width=int(3 * s))
        draw_glow(img, cx + 114 * s, cy - 6 * s, 26 * s, (96, 232, 255), 0.78)
        d.line([(cx + 58 * s, cy - 6 * s), (cx + 128 * s, cy - 6 * s)], fill=(164, 244, 255, 255), width=int(7 * s))
    elif weapon == "staff_dark":
        d.line([(cx + 82 * s, cy + 88 * s), (cx + 94 * s, cy - 92 * s)], fill=(86, 62, 74, 255), width=int(12 * s))
        draw_glow(img, cx + 96 * s, cy - 102 * s, 38 * s, (186, 78, 255), 0.9)
        d.ellipse((cx + 76 * s, cy - 122 * s, cx + 116 * s, cy - 82 * s), fill=(214, 124, 255, 255), outline=INK, width=int(4 * s))
    elif weapon == "staff_shaman":
        d.line([(cx + 82 * s, cy + 88 * s), (cx + 94 * s, cy - 92 * s)], fill=(124, 86, 52, 255), width=int(12 * s))
        draw_glow(img, cx + 96 * s, cy - 102 * s, 38 * s, (86, 242, 132), 0.88)
        d.ellipse((cx + 76 * s, cy - 122 * s, cx + 116 * s, cy - 82 * s), fill=(116, 248, 152, 255), outline=INK, width=int(4 * s))
    elif weapon == "spear":
        d.line([(cx + 74 * s, cy + 88 * s), (cx + 98 * s, cy - 108 * s)], fill=(142, 96, 54, 255), width=int(11 * s))
        d.polygon([(cx + 86 * s, cy - 96 * s), (cx + 104 * s, cy - 142 * s), (cx + 116 * s, cy - 92 * s)], fill=(212, 222, 234, 255), outline=INK)
    elif weapon == "hammer":
        d.line([(cx + 74 * s, cy + 78 * s), (cx + 94 * s, cy - 72 * s)], fill=(134, 92, 52, 255), width=int(13 * s))
        d.rounded_rectangle((cx + 58 * s, cy - 108 * s, cx + 132 * s, cy - 58 * s), radius=int(8 * s), fill=(242, 202, 86, 255), outline=INK, width=int(5 * s))


def make_unit_sprite(key: str) -> Image.Image:
    if key == "enemy.boss_warlord":
        W = 640
        img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        # Massive horned obsidian warlord with flaming giant battleaxe
        draw_glow(img, 320, 320, 210, (224, 52, 34), 0.35)
        draw_chibi_humanoid(
            img,
            skin=(92, 118, 76),
            tunic=(58, 52, 66),
            accent=(186, 42, 38),
            cape=(134, 26, 32),
            helmet="iron_orc",
            weapon="none",
            horns=True,
            eyes=(255, 76, 42),
            glow_eyes=True,
            scale=1.08,
        )
        # Spiked giant shoulder pauldrons
        for sx in (206, 434):
            d.ellipse((sx - 56, 276, sx + 56, 372), fill=(68, 64, 78, 255), outline=INK, width=7)
            d.polygon([(sx - 20, 282), (sx, 222), (sx + 20, 282)], fill=(218, 214, 206, 255), outline=INK)
        # Giant flaming battleaxe in right hand
        d.line([(456, 478), (512, 134)], fill=(72, 54, 48, 255), width=22)
        draw_glow(img, 524, 208, 108, (255, 98, 28), 0.9)
        axe = [(492, 138), (602, 184), (584, 304), (482, 266)]
        d.polygon(axe, fill=(92, 88, 104, 255), outline=INK)
        d.line([(592, 184), (576, 302)], fill=(255, 168, 48, 255), width=14)
        d.line(axe + [axe[0]], fill=INK, width=7)
        # Skull belt buckle
        d.ellipse((292, 408, 348, 458), fill=(228, 222, 206, 255), outline=INK, width=5)
        return apply_sprite_polish(img, (160, 160), outline_px=6, shadow_box=(110, 486, 530, 610), seed=601)

    W = 384
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if key == "enemy.goblin":
        draw_chibi_humanoid(
            img,
            skin=(108, 168, 72),
            tunic=(122, 88, 56),
            accent=(168, 62, 48),
            ears="goblin",
            weapon="dagger",
            eyes=(248, 212, 62),
            scale=0.86,
        )
    elif key == "enemy.wolf":
        # Fierce dark-grey dire wolf in 3/4 view
        # Tail
        d.polygon([(82, 216), (44, 158), (94, 174), (118, 222)], fill=(96, 102, 114, 255), outline=INK)
        # Legs
        for lx in (132, 176, 242, 276):
            d.rounded_rectangle((lx - 14, 232, lx + 14, 306), radius=10, fill=(84, 90, 102, 255), outline=INK, width=5)
        # Body
        d.ellipse((94, 158, 294, 268), fill=(112, 118, 132, 255), outline=INK, width=6)
        # Ruff mane
        d.ellipse((196, 136, 302, 242), fill=(146, 152, 166, 255), outline=INK, width=5)
        # Snout & head
        d.ellipse((226, 118, 336, 212), fill=(122, 128, 142, 255), outline=INK, width=6)
        d.polygon([(304, 160), (354, 174), (310, 198)], fill=(96, 100, 114, 255), outline=INK)
        # Pointed ears
        d.polygon([(238, 136), (244, 78), (274, 124)], fill=(104, 110, 124, 255), outline=INK)
        d.polygon([(276, 130), (296, 76), (308, 126)], fill=(104, 110, 124, 255), outline=INK)
        # Glowing amber eyes & fangs
        draw_glow(img, 292, 156, 18, (255, 196, 52), 0.75)
        d.ellipse((282, 146, 302, 166), fill=(255, 214, 62, 255), outline=INK, width=3)
        d.polygon([(318, 186), (324, 204), (332, 186)], fill=(250, 248, 242, 255))

    elif key == "enemy.orc_knight":
        draw_chibi_humanoid(
            img,
            skin=(92, 142, 74),
            tunic=(82, 86, 98),
            accent=(168, 48, 44),
            helmet="iron_orc",
            weapon="axe",
            shield=True,
            eyes=(246, 92, 58),
            scale=1.02,
        )
    elif key == "enemy.golem":
        # Massive mossy rune-carved stone golem
        stone = (128, 132, 140)
        # Thick legs
        d.rounded_rectangle((112, 254, 174, 336), radius=14, fill=shade_color(stone, 0.82), outline=INK, width=6)
        d.rounded_rectangle((210, 254, 272, 336), radius=14, fill=shade_color(stone, 0.76), outline=INK, width=6)
        # Hulking boulder torso
        body = [(92, 132), (168, 84), (248, 88), (302, 144), (284, 276), (104, 276)]
        d.polygon(body, fill=shade_color(stone, 1.0), outline=INK)
        d.line(body + [body[0]], fill=INK, width=6)
        # Giant fists
        d.ellipse((42, 168, 118, 266), fill=shade_color(stone, 1.06), outline=INK, width=6)
        d.ellipse((266, 168, 342, 266), fill=shade_color(stone, 0.86), outline=INK, width=6)
        # Glowing arcane core & eyes
        draw_glow(img, 192, 196, 48, (96, 224, 255), 0.88)
        d.polygon([(192, 162), (222, 196), (192, 230), (162, 196)], fill=(128, 236, 255, 255), outline=INK)
        for ex in (166, 218):
            d.ellipse((ex - 11, 116, ex + 11, 136), fill=(154, 246, 255, 255), outline=INK, width=3)

    elif key == "enemy.dark_acolyte":
        draw_chibi_humanoid(
            img,
            skin=(72, 64, 88),
            tunic=(76, 46, 108),
            accent=(146, 62, 188),
            cape=(56, 32, 84),
            helmet="hood",
            weapon="staff_dark",
            eyes=(224, 98, 255),
            glow_eyes=True,
            scale=0.96,
        )
    elif key == "enemy.wraith":
        # Floating ethereal spectral wraith with glowing cyan-violet aura
        draw_glow(img, 192, 174, 112, (112, 236, 255), 0.72)
        cloak = [(192, 58), (272, 128), (294, 274), (248, 318), (218, 282), (192, 336), (164, 284), (132, 318), (92, 274), (112, 128)]
        d.polygon(cloak, fill=(74, 126, 168, 228), outline=INK)
        d.line(cloak + [cloak[0]], fill=INK, width=5)
        # Inner hood darkness
        d.ellipse((146, 98, 238, 194), fill=(26, 36, 58, 255), outline=INK, width=5)
        # Glowing ghostly eyes
        for ex in (172, 212):
            draw_glow(img, ex, 146, 22, (132, 252, 255), 0.95)
            d.ellipse((ex - 10, 138, ex + 10, 156), fill=(214, 255, 255, 255))
        # Spectral claws
        d.line([(122, 196), (76, 228)], fill=(156, 244, 255, 240), width=12)
        d.line([(262, 196), (308, 228)], fill=(156, 244, 255, 240), width=12)

    elif key == "enemy.harpy":
        # Flying crimson-feathered harpy with sculpted layered wings & fierce visage
        for side in (-1, 1):
            c_outer = (178, 58, 76, 255) if side == -1 else (146, 44, 62, 255)
            c_inner = (212, 92, 98, 255) if side == -1 else (176, 70, 82, 255)
            wing = [
                (192 + side * 18, 174),
                (192 + side * 96, 98),
                (192 + side * 158, 114),
                (192 + side * 144, 168),
                (192 + side * 114, 198),
                (192 + side * 78, 214),
                (192 + side * 26, 214),
            ]
            d.polygon(wing, fill=c_outer, outline=INK)
            d.line(wing + [wing[0]], fill=INK, width=5)
            # Layered feather tips
            for fx, fy in [(136, 152), (108, 182), (76, 198)]:
                d.line([(192 + side * 38, 182), (192 + side * fx, fy)], fill=c_inner, width=8)
        # Body & golden talons
        d.ellipse((150, 158, 234, 264), fill=(192, 94, 108, 255), outline=INK, width=6)
        d.ellipse((168, 184, 216, 248), fill=(228, 172, 162, 255))
        for tx in (172, 212):
            d.line([(tx, 256), (tx - 6, 300)], fill=(238, 186, 68, 255), width=9)
            d.line([(tx - 16, 304), (tx + 8, 304)], fill=(238, 186, 68, 255), width=7)
        # Head, feathered crest & fierce glowing eyes
        d.ellipse((150, 96, 234, 174), fill=(234, 198, 178, 255), outline=INK, width=6)
        crest = [(146, 126), (166, 68), (192, 86), (218, 68), (238, 126), (192, 112)]
        d.polygon(crest, fill=(156, 38, 62, 255), outline=INK)
        for ex in (175, 209):
            d.ellipse((ex - 8, 128, ex + 8, 144), fill=(255, 214, 58, 255), outline=INK, width=2)
        d.line([(166, 122), (186, 130)], fill=INK, width=4)
        d.line([(218, 122), (198, 130)], fill=INK, width=4)

    elif key == "enemy.wyvern":
        # Winged emerald-obsidian drake wyvern with ribbed bat wings & barbed tail
        for side in (-1, 1):
            c_mem = (74, 142, 98, 255) if side == -1 else (54, 114, 78, 255)
            wing = [
                (192 + side * 20, 182),
                (192 + side * 102, 76),
                (192 + side * 164, 118),
                (192 + side * 144, 192),
                (192 + side * 104, 206),
                (192 + side * 66, 224),
                (192 + side * 24, 218),
            ]
            d.polygon(wing, fill=c_mem, outline=INK)
            d.line(wing + [wing[0]], fill=INK, width=6)
            # Wing bone ribs
            for rx, ry in [(152, 122), (138, 186), (102, 202)]:
                d.line([(192 + side * 98, 86), (192 + side * rx, ry)], fill=(42, 82, 58, 255), width=6)
        # Curving barbed tail
        tail = [(182, 254), (176, 318), (196, 344), (218, 316), (206, 254)]
        d.polygon(tail, fill=(52, 108, 76, 255), outline=INK)
        d.polygon([(176, 326), (196, 356), (216, 326), (196, 336)], fill=(196, 184, 124, 255), outline=INK)
        # Scaled dragon body & armored belly
        d.ellipse((142, 148, 242, 272), fill=(62, 126, 86, 255), outline=INK, width=6)
        d.ellipse((166, 180, 218, 254), fill=(204, 188, 122, 255), outline=INK, width=3)
        # Horned dragon head
        d.ellipse((144, 78, 240, 162), fill=(68, 138, 94, 255), outline=INK, width=6)
        d.polygon([(156, 94), (122, 42), (176, 84)], fill=(228, 212, 172, 255), outline=INK)
        d.polygon([(228, 94), (262, 42), (208, 84)], fill=(228, 212, 172, 255), outline=INK)
        for ex in (172, 212):
            draw_glow(img, ex, 118, 16, (255, 164, 42), 0.85)
            d.ellipse((ex - 8, 110, ex + 8, 126), fill=(255, 206, 54, 255), outline=INK, width=2)

    elif key == "enemy.shaman":
        draw_chibi_humanoid(
            img,
            skin=(98, 152, 84),
            tunic=(118, 76, 48),
            accent=(68, 186, 112),
            cape=(84, 128, 66),
            helmet="shaman_mask",
            weapon="staff_shaman",
            ears="goblin",
            eyes=(148, 255, 136),
            glow_eyes=True,
            scale=0.96,
        )
    elif key == "enemy.necromancer":
        draw_chibi_humanoid(
            img,
            skin=(178, 186, 196),
            tunic=(44, 38, 64),
            accent=(116, 62, 182),
            cape=(34, 26, 54),
            helmet="crown_skull",
            weapon="staff_dark",
            eyes=(124, 255, 176),
            glow_eyes=True,
            scale=1.0,
        )
    elif key == "hero.sir_roland":
        draw_glow(img, 192, 196, 116, (255, 212, 92), 0.36)
        draw_chibi_humanoid(
            img,
            skin=(238, 196, 164),
            tunic=(52, 114, 204),
            accent=(242, 198, 78),
            cape=(196, 46, 52),
            helmet="paladin",
            weapon="greatsword",
            shield=True,
            scale=1.04,
        )
    elif key == "hero.lyra":
        draw_glow(img, 192, 196, 112, (112, 232, 255), 0.36)
        draw_chibi_humanoid(
            img,
            skin=(244, 208, 182),
            tunic=(48, 146, 98),
            accent=(238, 198, 86),
            cape=(38, 118, 156),
            helmet="archer_hair",
            ears="elf",
            weapon="bow",
            scale=1.0,
        )
    elif key == "ally.soldier":
        draw_chibi_humanoid(
            img,
            skin=(236, 194, 162),
            tunic=(54, 116, 198),
            accent=(186, 194, 206),
            helmet="knight",
            weapon="sword",
            shield=True,
            scale=0.94,
        )
    elif key == "ally.paladin":
        draw_glow(img, 192, 196, 98, (255, 224, 112), 0.34)
        draw_chibi_humanoid(
            img,
            skin=(240, 200, 168),
            tunic=(226, 228, 236),
            accent=(244, 202, 82),
            cape=(62, 128, 218),
            helmet="paladin",
            weapon="hammer",
            shield=True,
            scale=0.98,
        )
    elif key == "ally.assassin":
        draw_chibi_humanoid(
            img,
            skin=(228, 188, 160),
            tunic=(62, 54, 86),
            accent=(198, 52, 74),
            cape=(44, 36, 68),
            helmet="hood",
            weapon="dagger",
            eyes=(236, 242, 255),
            scale=0.94,
        )
    elif key == "ally.militia":
        draw_chibi_humanoid(
            img,
            skin=(234, 192, 158),
            tunic=(76, 134, 182),
            accent=(166, 122, 74),
            helmet="militia_cap",
            weapon="spear",
            shield=False,
            scale=0.90,
        )

    is_flying = key in ("enemy.harpy", "enemy.wyvern", "enemy.wraith")
    sh_box = (92, 304, 292, 364) if is_flying else (86, 286, 298, 356)
    return apply_sprite_polish(img, (96, 96), outline_px=4, shadow_box=sh_box, seed=700 + hash(key) % 97)


# =============================================================================
# 3. PROJECTILES & ICONS (14 keys, 64x64 RGBA)
# =============================================================================

def make_projectile(key: str) -> Image.Image:
    W = 256
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if key == "proj.arrow":
        # Horizontal right-pointing stylized wooden arrow with white fletching & steel tip
        d.line([(36, 128), (192, 128)], fill=(166, 114, 62, 255), width=16)
        d.polygon([(176, 96), (232, 128), (176, 160), (190, 128)], fill=(214, 224, 238, 255), outline=INK)
        d.polygon([(24, 102), (76, 118), (62, 128), (76, 138), (24, 154), (42, 128)], fill=(242, 240, 234, 255), outline=INK)

    elif key == "proj.venom_arrow":
        draw_glow(img, 194, 128, 62, (92, 255, 82), 0.85)
        d.line([(36, 128), (192, 128)], fill=(78, 122, 68, 255), width=16)
        d.polygon([(172, 92), (234, 128), (172, 164), (188, 128)], fill=(96, 246, 86, 255), outline=INK)
        d.polygon([(24, 102), (76, 118), (62, 128), (76, 138), (24, 154), (42, 128)], fill=(122, 228, 104, 255), outline=INK)
        for dx, dy in [(152, 156), (178, 168)]:
            d.ellipse((dx - 8, dy - 8, dx + 8, dy + 8), fill=(116, 255, 96, 255), outline=INK, width=2)

    elif key == "proj.magic_bolt":
        draw_glow(img, 146, 128, 86, (186, 88, 255), 0.95)
        d.polygon([(26, 128), (156, 84), (226, 128), (156, 172)], fill=(176, 96, 255, 255), outline=INK)
        d.ellipse((116, 86, 206, 170), fill=(228, 176, 255, 255), outline=INK, width=4)
        d.ellipse((142, 106, 186, 150), fill=(255, 252, 255, 255))

    elif key == "proj.frost_bolt":
        draw_glow(img, 148, 128, 82, (108, 228, 255), 0.92)
        pts = [(28, 128), (138, 88), (232, 128), (138, 168)]
        d.polygon(pts, fill=(114, 222, 255, 255), outline=INK)
        d.polygon([(60, 128), (140, 102), (218, 128), (140, 132)], fill=(222, 250, 255, 255))
        d.line(pts + [pts[0]], fill=INK, width=5)

    elif key == "proj.cannonball":
        # Heavy iron cannonball with sizzling lit fuse
        draw_glow(img, 182, 74, 42, (255, 164, 48), 0.9)
        d.ellipse((54, 62, 198, 206), fill=(68, 72, 84, 255), outline=INK, width=8)
        d.ellipse((78, 84, 126, 126), fill=(142, 150, 168, 255))
        d.line([(164, 92), (192, 66)], fill=(182, 146, 94, 255), width=10)
        d.ellipse((178, 50, 212, 84), fill=(255, 212, 68, 255), outline=INK, width=4)

    elif key == "proj.lightning":
        draw_glow(img, 128, 128, 96, (96, 226, 255), 0.95)
        bolt = [(34, 134), (108, 86), (102, 122), (168, 84), (156, 118), (226, 124), (148, 174), (156, 138), (94, 172), (102, 138)]
        d.polygon(bolt, fill=(138, 240, 255, 255), outline=INK)
        d.line([(54, 134), (112, 104), (164, 118), (208, 124)], fill=(255, 255, 255, 255), width=10)

    elif key == "proj.meteor":
        draw_glow(img, 128, 132, 108, (255, 108, 28), 0.96)
        # Blazing tail
        d.polygon([(36, 42), (146, 76), (186, 154), (112, 188), (58, 132)], fill=(255, 124, 34, 235))
        d.polygon([(64, 64), (150, 92), (176, 148), (118, 176)], fill=(255, 206, 62, 245))
        # Molten volcanic rock core
        d.ellipse((104, 106, 216, 216), fill=(96, 54, 48, 255), outline=INK, width=7)
        d.line([(126, 142), (164, 166), (194, 148)], fill=(255, 172, 48, 255), width=9)
        d.line([(142, 186), (176, 166), (196, 192)], fill=(255, 112, 32, 255), width=7)

    return apply_sprite_polish(img, (64, 64), outline_px=3, add_shadow=False, texture_strength=0.02, seed=800 + hash(key) % 97)


def make_icon(key: str) -> Image.Image:
    W = 256
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    if key == "icon.reinforcements":
        # Royal blue medieval badge with twin crossed spears & brass horn
        d.ellipse((24, 24, 232, 232), fill=(44, 108, 192, 255), outline=(242, 202, 86, 255), width=14)
        d.line([(68, 188), (188, 68)], fill=(224, 232, 244, 255), width=16)
        d.line([(188, 188), (68, 68)], fill=(224, 232, 244, 255), width=16)
        # Golden war horn
        d.polygon([(78, 144), (166, 98), (182, 152), (90, 166)], fill=(244, 202, 84, 255), outline=INK)
        d.ellipse((152, 96, 192, 156), fill=(196, 142, 42, 255), outline=INK, width=5)

    elif key == "icon.meteor_strike":
        # Fiery crimson-gold spell medallion with falling blazing meteor
        d.ellipse((24, 24, 232, 232), fill=(156, 42, 36, 255), outline=(246, 194, 72, 255), width=14)
        draw_glow(img, 138, 142, 84, (255, 148, 38), 0.85)
        d.polygon([(52, 54), (144, 88), (176, 164), (104, 184)], fill=(255, 168, 42, 255))
        d.ellipse((104, 108, 196, 198), fill=(86, 46, 42, 255), outline=INK, width=6)
        d.line([(124, 138), (156, 162), (180, 146)], fill=(255, 214, 76, 255), width=8)

    elif key == "icon.gold":
        # Gleaming embossed medieval gold coin
        d.ellipse((28, 34, 228, 234), fill=(196, 138, 34, 255), outline=INK, width=8)
        d.ellipse((28, 22, 228, 222), fill=(248, 206, 74, 255), outline=INK, width=8)
        d.ellipse((52, 46, 204, 198), fill=(234, 182, 52, 255), outline=(255, 236, 142, 255), width=6)
        # Crown emboss inside coin
        crown = [(84, 152), (80, 102), (108, 122), (128, 86), (148, 122), (176, 102), (172, 152)]
        d.polygon(crown, fill=(255, 232, 122, 255), outline=(176, 122, 24, 255))

    elif key == "icon.heart":
        # Glossy ruby fantasy heart
        d.ellipse((34, 48, 138, 152), fill=(224, 46, 62, 255))
        d.ellipse((118, 48, 222, 152), fill=(208, 38, 56, 255))
        d.polygon([(40, 118), (216, 118), (128, 224)], fill=(216, 42, 58, 255))
        # Specular highlight
        d.ellipse((58, 68, 96, 98), fill=(255, 164, 172, 220))

    elif key == "icon.star":
        # Golden 5-point faceted victory star
        pts = []
        for i in range(10):
            ang = i * math.pi / 5.0 - math.pi / 2.0
            rad = 104 if i % 2 == 0 else 48
            pts.append((128 + math.cos(ang) * rad, 132 + math.sin(ang) * rad))
        d.polygon(pts, fill=(250, 208, 68, 255), outline=INK)
        d.polygon([pts[0], pts[1], (128, 132), pts[9]], fill=(255, 238, 148, 255))
        d.line(pts + [pts[0]], fill=INK, width=7)

    elif key == "icon.shield":
        # Heraldic royal knight kite shield
        sh = [(48, 36), (208, 36), (208, 136), (128, 224), (48, 136)]
        d.polygon(sh, fill=(52, 118, 206, 255), outline=INK)
        d.polygon([(128, 36), (208, 36), (208, 136), (128, 224)], fill=(38, 92, 174, 255))
        d.line(sh + [sh[0]], fill=(242, 204, 88, 255), width=14)
        d.line([(128, 48), (128, 206)], fill=(242, 204, 88, 255), width=12)
        d.line([(62, 108), (194, 108)], fill=(242, 204, 88, 255), width=12)

    elif key == "icon.skull":
        # Stylized fantasy enemy wave skull
        d.ellipse((54, 38, 202, 174), fill=(232, 228, 216, 255), outline=INK, width=7)
        d.rounded_rectangle((84, 148, 172, 214), radius=16, fill=(224, 220, 208, 255), outline=INK, width=7)
        # Eye sockets & nose
        d.ellipse((78, 92, 118, 134), fill=(36, 28, 34, 255))
        d.ellipse((138, 92, 178, 134), fill=(36, 28, 34, 255))
        d.polygon([(128, 132), (116, 156), (140, 156)], fill=(36, 28, 34, 255))
        for tx in (104, 128, 152):
            d.line([(tx, 176), (tx, 212)], fill=INK, width=5)

    return apply_sprite_polish(img, (64, 64), outline_px=4, add_shadow=False, texture_strength=0.03, seed=900 + hash(key) % 97)


# =============================================================================
# 4. MAPS & TITLE BACKGROUND (7 keys, 1280x720 PNG)
# =============================================================================

def parse_shared_map_layout(map_id: str) -> Optional[dict]:
    """
    If packages/shared/src/data/maps/ exists, parses paths & buildSlots for map_id
    so biome maps frame the exact canonical road & build slots without clutter!
    """
    maps_dir = ROOT_DIR / "packages" / "shared" / "src" / "data" / "maps"
    if not maps_dir.exists():
        return None
    # Search .ts files for matching id: 'map_01' etc.
    for ts_file in maps_dir.glob("*.ts"):
        text = ts_file.read_text(encoding="utf-8", errors="ignore")
        if f"'{map_id}'" not in text and f'"{map_id}"' not in text:
            continue
        # Extract block for this map if multiple maps are in one file
        id_pat = re.search(rf"id\s*:\s*['\"]{re.escape(map_id)}['\"]", text)
        if not id_pat:
            continue
        sub = text[id_pat.start():]
        next_map = re.search(r"id\s*:\s*['\"](map_\d+|endless)['\"]", sub[20:])
        if next_map:
            sub = sub[: 20 + next_map.start()]

        # Parse paths -> waypoints
        paths: List[List[Tuple[float, float]]] = []
        for wp_m in re.finditer(r"waypoints\s*:\s*\[(.*?)\]", sub, flags=re.S):
            pts = [(float(x), float(y)) for x, y in re.findall(r"\{\s*x\s*:\s*([\d.]+)\s*,\s*y\s*:\s*([\d.]+)\s*\}", wp_m.group(1))]
            if len(pts) >= 2:
                paths.append(pts)

        # Parse buildSlots
        slots: List[Tuple[float, float]] = []
        bs_m = re.search(r"buildSlots\s*:\s*\[(.*?)\]", sub, flags=re.S)
        if bs_m:
            slots = [(float(x), float(y)) for x, y in re.findall(r"x\s*:\s*([\d.]+)\s*,\s*y\s*:\s*([\d.]+)", bs_m.group(1))]

        if paths:
            return {"paths": paths, "slots": slots}
    return None


DEFAULT_MAP_PATHS: Dict[str, List[List[Tuple[float, float]]]] = {
    "map_01": [[(0, 340), (220, 340), (310, 210), (580, 210), (670, 460), (960, 460), (1060, 310), (1280, 310)]],
    "map_02": [
        [(0, 220), (260, 220), (420, 340), (760, 340), (940, 240), (1280, 240)],
        [(0, 500), (280, 500), (420, 340), (760, 340), (940, 460), (1280, 460)],
    ],
    "map_03": [[(0, 190), (340, 190), (420, 350), (220, 490), (720, 520), (880, 260), (1280, 260)]],
    "map_04": [
        [(0, 180), (360, 180), (540, 360), (920, 360), (1280, 260)],
        [(0, 540), (360, 540), (540, 360), (920, 360), (1280, 460)],
    ],
    "map_05": [
        [(0, 190), (310, 190), (470, 360), (830, 360), (1280, 360)],
        [(0, 530), (310, 530), (470, 360), (830, 360), (1280, 360)],
    ],
    "endless": [
        [(0, 180), (300, 180), (480, 360), (820, 360), (1020, 220), (1280, 220)],
        [(0, 540), (300, 540), (480, 360), (820, 360), (1020, 500), (1280, 500)],
    ],
}


def point_to_segments_dist(px: float, py: float, paths: List[List[Tuple[float, float]]]) -> float:
    best = 1e9
    for path in paths:
        for i in range(len(path) - 1):
            x1, y1 = path[i]
            x2, y2 = path[i + 1]
            dx, dy = x2 - x1, y2 - y1
            l2 = dx * dx + dy * dy
            t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
            cx, cy = x1 + t * dx, y1 + t * dy
            d = math.hypot(px - cx, py - cy)
            if d < best:
                best = d
    return best


def draw_alpine_fir(draw: ImageDraw.ImageDraw, x: float, y: float, r: float):
    """Snow-dusted evergreen pine tree for Frostpeak Pass."""
    draw.ellipse((x - r * 0.85, y + r * 0.2, x + r * 0.95, y + r * 0.82), fill=(72, 104, 132, 88))
    draw.rectangle((x - r * 0.16, y + r * 0.1, x + r * 0.16, y + r * 0.62), fill=(86, 58, 42, 255), outline=INK, width=2)
    tiers = [
        (y + r * 0.22, r * 0.95, r * 0.62, (36, 78, 82)),
        (y - r * 0.16, r * 0.78, r * 0.56, (48, 98, 98)),
        (y - r * 0.50, r * 0.58, r * 0.50, (62, 118, 116)),
    ]
    for base_y, hw, h, col in tiers:
        tri = [(x - hw, base_y), (x, base_y - h), (x + hw, base_y)]
        draw.polygon(tri, fill=shade_color(col, 1.0), outline=INK)
        # Snow cap along upper edge of each tier
        snow = [(x - hw * 0.56, base_y - h * 0.42), (x, base_y - h), (x + hw * 0.56, base_y - h * 0.42), (x, base_y - h * 0.25)]
        draw.polygon(snow, fill=(238, 248, 255, 245))
        draw.line(tri + [tri[0]], fill=INK, width=2)


def draw_rotated_bridge(img: Image.Image, cx: float, cy: float, ang_rad: float, length: float = 96, width: float = 64):
    """Draws a crisp planked wooden swamp bridge rotated to match the exact road angle."""
    bw, bh = int(length + 32), int(width + 32)
    patch = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    pd = ImageDraw.Draw(patch)
    x0, y0 = 16, 16
    x1, y1 = bw - 16, bh - 16
    # Shadow underneath bridge
    pd.rectangle((x0 + 4, y0 + 6, x1 + 4, y1 + 8), fill=(18, 24, 22, 110))
    # Planks
    num_planks = max(6, int(length / 13))
    pw = length / num_planks
    for i in range(num_planks):
        px0 = x0 + i * pw
        px1 = px0 + pw - 2
        tone = 0.92 + 0.14 * ((i % 3) - 1)
        pd.rectangle((px0, y0, px1, y1), fill=shade_color((136, 92, 54), tone), outline=INK, width=2)
    # Guard rails & posts
    for ry in (y0 + 2, y1 - 8):
        pd.rectangle((x0 - 4, ry, x1 + 4, ry + 6), fill=(96, 64, 38, 255), outline=INK, width=2)
        for px in (x0, (x0 + x1) * 0.5, x1):
            pd.ellipse((px - 6, ry - 3, px + 6, ry + 9), fill=(162, 112, 64, 255), outline=INK, width=2)
    rot = patch.rotate(-math.degrees(ang_rad), resample=Image.Resampling.BICUBIC, expand=True)
    ox = int(round(cx - rot.width / 2.0))
    oy = int(round(cy - rot.height / 2.0))
    img.alpha_composite(rot, (ox, oy))


def draw_pine_tree(draw: ImageDraw.ImageDraw, x: float, y: float, r: float, palette: Tuple[Tuple[int, int, int], ...]):
    # Ground shadow
    draw.ellipse((x - r * 0.9, y + r * 0.15, x + r * 1.1, y + r * 0.95), fill=(18, 22, 18, 72))
    # Trunk
    draw.rectangle((x - r * 0.18, y, x + r * 0.18, y + r * 0.6), fill=(92, 62, 38, 255), outline=INK, width=2)
    # Layered leafy clusters (Kingdom Rush / Tiny Swords stylized puffs)
    c_dark, c_mid, c_hi = palette
    puffs = [
        (x - r * 0.45, y - r * 0.08, r * 0.62, c_dark),
        (x + r * 0.42, y - r * 0.06, r * 0.58, c_dark),
        (x, y - r * 0.42, r * 0.72, c_mid),
        (x - r * 0.22, y - r * 0.62, r * 0.48, c_hi),
    ]
    for px, py, pr, col in puffs:
        draw.ellipse((px - pr, py - pr * 0.88, px + pr, py + pr * 0.88), fill=shade_color(col, 1.0), outline=INK, width=2)


def draw_rock(draw: ImageDraw.ImageDraw, x: float, y: float, r: float, base_col: Tuple[int, int, int]):
    draw.ellipse((x - r * 0.95, y + r * 0.15, x + r * 1.05, y + r * 0.78), fill=(16, 16, 22, 68))
    pts = [
        (x - r * 0.9, y + r * 0.35),
        (x - r * 0.65, y - r * 0.45),
        (x + r * 0.1, y - r * 0.62),
        (x + r * 0.82, y - r * 0.22),
        (x + r * 0.92, y + r * 0.38),
    ]
    draw.polygon(pts, fill=shade_color(base_col, 0.95), outline=INK)
    hi = [pts[1], pts[2], (x + r * 0.18, y + r * 0.05), (x - r * 0.52, y + r * 0.08)]
    draw.polygon(hi, fill=shade_color(base_col, 1.18))
    draw.line(pts + [pts[0]], fill=INK, width=2)


def make_biome_map(map_id: str) -> Image.Image:
    W, H = 1280, 720
    biome_cfg = {
        "map_01": {
            "seed": 101,
            "ground_a": (96, 152, 68),
            "ground_b": (128, 178, 82),
            "ground_c": (76, 126, 54),
            "road_outer": (146, 114, 74),
            "road_inner": (196, 164, 112),
            "tree": ((44, 102, 48), (64, 134, 58), (94, 168, 72)),
            "rock": (136, 134, 126),
            "accent": "meadow",
        },
        "map_02": {
            "seed": 202,
            "ground_a": (68, 102, 74),
            "ground_b": (92, 122, 82),
            "ground_c": (48, 76, 62),
            "road_outer": (98, 86, 64),
            "road_inner": (144, 128, 96),
            "tree": ((38, 72, 54), (56, 98, 66), (82, 126, 78)),
            "rock": (98, 108, 96),
            "accent": "marsh",
        },
        "map_03": {
            "seed": 303,
            "ground_a": (196, 218, 232),
            "ground_b": (228, 240, 248),
            "ground_c": (152, 184, 206),
            "road_outer": (128, 138, 148),
            "road_inner": (176, 182, 188),
            "tree": ((42, 82, 84), (66, 116, 112), (218, 238, 248)),
            "rock": (126, 138, 152),
            "accent": "snow",
        },
        "map_04": {
            "seed": 404,
            "ground_a": (68, 56, 58),
            "ground_b": (92, 74, 72),
            "ground_c": (46, 38, 42),
            "road_outer": (106, 82, 68),
            "road_inner": (142, 112, 92),
            "tree": ((84, 54, 48), (114, 68, 52), (178, 84, 44)),
            "rock": (78, 68, 72),
            "accent": "volcano",
        },
        "map_05": {
            "seed": 505,
            "ground_a": (58, 56, 70),
            "ground_b": (78, 76, 92),
            "ground_c": (40, 38, 52),
            "road_outer": (92, 88, 104),
            "road_inner": (126, 122, 138),
            "tree": ((48, 44, 66), (68, 62, 88), (102, 74, 118)),
            "rock": (84, 82, 98),
            "accent": "bastion",
        },
        "endless": {
            "seed": 606,
            "ground_a": (88, 126, 76),
            "ground_b": (122, 154, 88),
            "ground_c": (66, 98, 64),
            "road_outer": (132, 122, 102),
            "road_inner": (182, 168, 138),
            "tree": ((46, 94, 58), (68, 128, 72), (106, 162, 86)),
            "rock": (144, 142, 138),
            "accent": "citadel",
        },
    }[map_id]

    layout = parse_shared_map_layout(map_id)
    paths = layout["paths"] if layout else DEFAULT_MAP_PATHS[map_id]
    slots = layout["slots"] if layout else []

    # 1. Painterly base terrain using multi-octave noise
    n1 = fbm_noise(H, W, seed=biome_cfg["seed"], octaves=(28, 72, 150, 280))
    n2 = fbm_noise(H, W, seed=biome_cfg["seed"] + 19, octaves=(12, 34, 82))
    ga = np.array(biome_cfg["ground_a"], dtype=np.float32)
    gb = np.array(biome_cfg["ground_b"], dtype=np.float32)
    gc = np.array(biome_cfg["ground_c"], dtype=np.float32)

    base = ga[None, None, :] * (1.0 - n1[:, :, None]) + gb[None, None, :] * n1[:, :, None]
    # Add rich low-elevation darker shading patches (softer on snow so snow stays clean & crisp)
    accent = biome_cfg["accent"]
    patch_amp = 0.24 if accent == "snow" else 0.52
    dark_mask = np.clip((0.46 - n2) * 1.9, 0.0, patch_amp)[:, :, None]
    base = base * (1.0 - dark_mask) + gc[None, None, :] * dark_mask

    # Biome-specific terrain features (swamp water pools, flowing lava rivers, fortress flagstones)
    if accent == "marsh":
        water_mask = np.clip((0.33 - n1) * 9.0, 0.0, 1.0)
        water_col = np.array([38, 84, 88], dtype=np.float32)
        foam_mask = np.clip((0.37 - n1) * 9.0, 0.0, 1.0) - water_mask
        base = base * (1 - water_mask[:, :, None]) + water_col * water_mask[:, :, None]
        base = base * (1 - foam_mask[:, :, None] * 0.42) + np.array([112, 156, 138]) * (foam_mask[:, :, None] * 0.42)
    elif accent == "volcano":
        # Smooth flowing molten magma rim along top & bottom caldera edges
        yy, xx = np.mgrid[0:H, 0:W]
        wave_top = 54.0 + 30.0 * np.sin(xx / 135.0) + 28.0 * (n1 - 0.5)
        wave_bot = H - 54.0 - 30.0 * np.cos(xx / 145.0) + 28.0 * (n1 - 0.5)
        lava_top = np.clip((wave_top - yy) / 26.0, 0.0, 1.0)
        lava_bot = np.clip((yy - wave_bot) / 26.0, 0.0, 1.0)
        lava_mask = np.maximum(lava_top, lava_bot)
        hot_core = np.clip((lava_mask - 0.35) * 1.7 + (n1 - 0.5) * 0.45, 0.0, 1.0) * (lava_mask > 0.2)
        glow_rim = np.clip((lava_mask + 0.35) * 1.2, 0.0, 1.0) * (1.0 - lava_mask)
        base = base + np.array([96, 28, 10]) * glow_rim[:, :, None]
        base = base * (1 - lava_mask[:, :, None]) + np.array([228, 72, 20]) * lava_mask[:, :, None]
        base = base * (1 - hot_core[:, :, None] * 0.82) + np.array([255, 208, 68]) * (hot_core[:, :, None] * 0.82)
    elif accent == "bastion":
        # Subtle stone courtyard flagstone grid
        grid_x = ((np.arange(W) % 64) < 2).astype(np.float32)[None, :]
        grid_y = ((np.arange(H) % 64) < 2).astype(np.float32)[:, None]
        seams = np.maximum(grid_x, grid_y) * 0.24
        base = base * (1.0 - seams[:, :, None])

    # Subtle vignette for cinematic focus
    yy, xx = np.mgrid[0:H, 0:W]
    vx = (xx - W * 0.5) / (W * 0.55)
    vy = (yy - H * 0.5) / (H * 0.58)
    vig = np.clip(1.0 - 0.22 * (vx * vx + vy * vy), 0.72, 1.0)
    base = np.clip(base * vig[:, :, None], 0, 255).astype(np.uint8)

    img = Image.fromarray(base, mode="RGB").convert("RGBA")

    # 2. Soft earthy road corridors (painted cleanly with subtle border & cobblestone specks)
    road_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(road_layer)
    outer_c = shade_color(biome_cfg["road_outer"], 1.0, alpha=235)
    inner_c = shade_color(biome_cfg["road_inner"], 1.0, alpha=242)
    hi_c = shade_color(biome_cfg["road_inner"], 1.12, alpha=160)

    def draw_smooth_road(width_px: int, color: Tuple[int, int, int, int]):
        for path in paths:
            for i in range(len(path) - 1):
                rd.line([path[i], path[i + 1]], fill=color, width=width_px)
            for px, py in path:
                r = width_px / 2.0
                rd.ellipse((px - r, py - r, px + r, py + r), fill=color)

    draw_smooth_road(68, outer_c)
    draw_smooth_road(52, inner_c)
    draw_smooth_road(26, hi_c)

    # Texture the road lightly with noise
    r_arr = np.array(road_layer, dtype=np.float32)
    r_noise = (n2 - 0.5) * 34.0
    r_arr[:, :, :3] = np.clip(r_arr[:, :, :3] + r_noise[:, :, None], 0, 255)
    road_layer = Image.fromarray(r_arr.astype(np.uint8), mode="RGBA").filter(ImageFilter.GaussianBlur(radius=0.8))
    img.alpha_composite(road_layer)

    # 3. Scenic non-cluttered biome decorations (keeping roads & build slots clear!)
    decor = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(decor)
    rng = random.Random(biome_cfg["seed"] * 17)

    # Tiny grass tufts / flowers / snow drifts / embers across open terrain
    for _ in range(180):
        tx = rng.uniform(20, W - 20)
        ty = rng.uniform(20, H - 20)
        if point_to_segments_dist(tx, ty, paths) < 58:
            continue
        if any(math.hypot(tx - sx, ty - sy) < 48 for sx, sy in slots):
            continue
        if accent == "meadow":
            dd.line([(tx, ty), (tx - 4, ty - 8)], fill=(68, 128, 48, 180), width=2)
            dd.line([(tx, ty), (tx + 4, ty - 9)], fill=(86, 152, 58, 180), width=2)
            if rng.random() < 0.25:
                fc = rng.choice([(248, 224, 92, 220), (242, 118, 118, 220), (244, 244, 252, 220)])
                dd.ellipse((tx - 3, ty - 10, tx + 3, ty - 4), fill=fc)
        elif accent == "snow":
            dd.ellipse((tx - 16, ty - 5, tx + 16, ty + 5), fill=(246, 252, 255, 130))
        elif accent == "volcano":
            if rng.random() < 0.35:
                dd.ellipse((tx - 3, ty - 3, tx + 3, ty + 3), fill=(255, 138, 42, 185))
        elif accent == "marsh":
            dd.line([(tx, ty), (tx - 3, ty - 11)], fill=(62, 106, 62, 190), width=2)
            dd.line([(tx + 3, ty), (tx + 6, ty - 10)], fill=(78, 124, 68, 190), width=2)

    # Wooden bridges aligned cleanly along road segments in Misty Marsh
    if accent == "marsh":
        for path in paths:
            for i in range(len(path) - 1):
                x1, y1 = path[i]
                x2, y2 = path[i + 1]
                seg_len = math.hypot(x2 - x1, y2 - y1)
                mx, my = (x1 + x2) * 0.5, (y1 + y2) * 0.5
                ang = math.atan2(y2 - y1, x2 - x1)
                if seg_len > 140 and 220 < mx < 980:
                    # Swamp creek crossing underneath the bridge
                    perp = ang + math.pi / 2.0
                    c_pts = [
                        (mx + math.cos(perp) * 86, my + math.sin(perp) * 86),
                        (mx - math.cos(perp) * 86, my - math.sin(perp) * 86),
                    ]
                    dd.line(c_pts, fill=(38, 86, 92, 210), width=62)
                    dd.line(c_pts, fill=(68, 122, 124, 150), width=34)
                    draw_rotated_bridge(decor, mx, my, ang, length=98, width=64)
                    break

    # Perimeter trees, rocks, and landmarks (avoiding roads, build slots, and HUD safe zones)
    placed: List[Tuple[float, float, float]] = []
    candidates: List[Tuple[float, float]] = []
    for _ in range(340):
        px = rng.uniform(24, W - 24)
        py = rng.uniform(22, H - 22)
        candidates.append((px, py))
    candidates.sort(key=lambda p: p[1])  # Painter's algorithm Y-sort

    for px, py in candidates:
        # Keep roads and build slots crisp & unobstructed
        if point_to_segments_dist(px, py, paths) < 78:
            continue
        if any(math.hypot(px - sx, py - sy) < 68 for sx, sy in slots):
            continue
        if any(math.hypot(px - ox, py - oy) < (orad + 26) for ox, oy, orad in placed):
            continue
        # Favor framing edges & calm pockets
        near_edge = px < 170 or px > W - 170 or py < 120 or py > H - 125
        if not near_edge and rng.random() > 0.30:
            continue
        # Keep volcanic lava edges clear of floating rocks
        if accent == "volcano" and (py < 74 or py > H - 74):
            continue

        r = rng.uniform(22, 34)
        if accent == "snow" and rng.random() < 0.78:
            draw_alpine_fir(dd, px, py, r)
        elif accent in ("meadow", "marsh", "citadel") and rng.random() < 0.74:
            draw_pine_tree(dd, px, py, r, biome_cfg["tree"])
        else:
            draw_rock(dd, px, py, r * 0.85, biome_cfg["rock"])
        placed.append((px, py, r))

    # Castle bastion gatehouse landmark at right road exit (defended kingdom!)
    exit_y = paths[0][-1][1]
    gx, gy = W - 26, max(120, min(H - 120, exit_y))
    dd.rectangle((gx - 32, gy - 78, W, gy + 78), fill=(122, 124, 134, 255), outline=INK, width=4)
    for ty in (gy - 66, gy + 66):
        dd.ellipse((gx - 42, ty - 28, gx + 14, ty + 28), fill=(144, 146, 158, 255), outline=INK, width=4)
        dd.ellipse((gx - 28, ty - 18, gx + 2, ty + 18), fill=(52, 114, 198, 255), outline=INK, width=3)

    img.alpha_composite(decor)

    # Atmospheric mist overlay for Misty Marsh / iron braziers for Obsidian Bastion & Eternal Siege
    if accent == "marsh":
        mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        md = ImageDraw.Draw(mist)
        for mx, my, mr in [(220, 140, 180), (980, 560, 210), (620, 120, 170)]:
            md.ellipse((mx - mr, my - mr * 0.45, mx + mr, my + mr * 0.45), fill=(196, 224, 208, 36))
        mist = mist.filter(ImageFilter.GaussianBlur(radius=36))
        img.alpha_composite(mist)
    elif accent in ("bastion", "citadel"):
        brazier_pts = [(180, 96), (640, 88), (1080, 96), (180, 624), (1080, 624)] if accent == "bastion" else [(610, 274), (610, 446), (1120, 270), (1120, 450)]
        for tx, ty in brazier_pts:
            if point_to_segments_dist(tx, ty, paths) < 55:
                continue
            draw_glow(img, tx, ty, 58, (255, 138, 42), 0.62)
            d_i = ImageDraw.Draw(img)
            d_i.ellipse((tx - 16, ty - 12, tx + 16, ty + 14), fill=(62, 58, 72, 255), outline=INK, width=3)
            d_i.ellipse((tx - 10, ty - 10, tx + 10, ty + 8), fill=(255, 168, 46, 255), outline=INK, width=2)
            d_i.ellipse((tx - 5, ty - 7, tx + 5, ty + 2), fill=(255, 242, 152, 255))

    return img.convert("RGB")


def make_title_bg() -> Image.Image:
    """Heroic golden-hour stylized medieval bastion splash background (1280x720)."""
    W, H = 1280, 720
    yy, xx = np.mgrid[0:H, 0:W]
    t = yy / float(H)

    # Smooth dramatic twilight-to-golden-hour fantasy sky gradient
    top_col = np.array([22, 32, 74], dtype=np.float32)
    mid_col = np.array([128, 68, 106], dtype=np.float32)
    hor_col = np.array([250, 174, 86], dtype=np.float32)
    upper = np.clip(t / 0.46, 0.0, 1.0)[:, :, None]
    lower = np.clip((t - 0.46) / 0.30, 0.0, 1.0)[:, :, None]
    sky = top_col * (1 - upper) + mid_col * upper
    sky = np.where(t[:, :, None] > 0.46, mid_col * (1 - lower) + hor_col * lower, sky)

    # Radiant golden sun halo behind citadel
    sun_x, sun_y = W * 0.50, H * 0.41
    dist = np.hypot((xx - sun_x) / 1.25, yy - sun_y)
    sun_glow = np.exp(-dist / 195.0)[:, :, None]
    sky = np.clip(sky + np.array([255, 224, 142]) * sun_glow * 0.80, 0, 255)

    img = Image.fromarray(np.clip(sky, 0, 255).astype(np.uint8), mode="RGB").convert("RGBA")

    # Soft painterly horizontal stylized fantasy clouds (zero blotchy noise!)
    clouds = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(clouds)
    for cx, cy, rx, ry, col in [
        (210, 118, 220, 34, (255, 198, 152, 62)),
        (1060, 134, 240, 38, (255, 192, 146, 58)),
        (360, 210, 190, 28, (255, 214, 162, 68)),
        (930, 222, 210, 30, (255, 210, 156, 66)),
        (640, 96, 260, 32, (218, 154, 168, 46)),
        (160, 290, 210, 26, (255, 224, 162, 74)),
        (1120, 282, 220, 26, (255, 220, 158, 72)),
    ]:
        cd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=col)
        cd.ellipse((cx - rx * 0.65, cy - ry * 1.45, cx + rx * 0.45, cy + ry * 0.6), fill=col)
    clouds = clouds.filter(ImageFilter.GaussianBlur(radius=18))
    img.alpha_composite(clouds)

    d = ImageDraw.Draw(img)
    # Twinkling twilight stars near zenith
    rng = random.Random(88)
    for _ in range(36):
        sx, sy = rng.uniform(30, W - 30), rng.uniform(14, 175)
        sr = rng.uniform(1.2, 2.6)
        d.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=(255, 246, 214, rng.randint(110, 210)))

    # Layered atmospheric alpine mountains with sunlit golden ridges
    m1 = [(0, 480), (140, 306), (290, 392), (470, 256), (660, 384), (840, 248), (1050, 376), (1210, 286), (1280, 358), (1280, 720), (0, 720)]
    d.polygon(m1, fill=(76, 62, 108, 255))
    m2 = [(0, 520), (190, 384), (370, 444), (610, 352), (820, 434), (1040, 360), (1280, 446), (1280, 720), (0, 720)]
    d.polygon(m2, fill=(52, 58, 92, 255))

    # Mist band at mountain base for rich depth
    mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(mist)
    md.rectangle((0, 395, W, 505), fill=(255, 206, 146, 56))
    mist = mist.filter(ImageFilter.GaussianBlur(radius=28))
    img.alpha_composite(mist)
    d = ImageDraw.Draw(img)

    # Heroic Kingdom Bastion Citadel on rocky crag with shaded masonry & golden rim light
    crag = [(378, 520), (460, 384), (820, 384), (902, 520)]
    d.polygon(crag, fill=(58, 58, 78, 255), outline=INK)
    d.polygon([(460, 384), (620, 384), (585, 520), (378, 520)], fill=(74, 72, 94, 255))

    def draw_castle_tower(tx: float, ty: float, tw: float, bottom_y: float, roof_col: Tuple[int, int, int], roof_h: float):
        x0, x1 = tx - tw / 2, tx + tw / 2
        d.rectangle((x0, ty, x1, bottom_y), fill=(86, 88, 114, 255), outline=INK, width=3)
        # Sunlit left edge & cool shadowed right half
        d.rectangle((x0 + 3, ty + 3, x0 + tw * 0.24, bottom_y - 3), fill=(138, 132, 152, 255))
        d.rectangle((tx + tw * 0.08, ty + 3, x1 - 3, bottom_y - 3), fill=(62, 64, 88, 255))
        # Subtle stone courses
        for sy in range(int(ty + 22), int(bottom_y - 8), 22):
            d.line([(x0 + 4, sy), (x1 - 4, sy)], fill=(52, 52, 72, 160), width=2)
        # Battlement collar
        for bx in range(int(x0 - 4), int(x1), 16):
            d.rectangle((bx, ty - 8, bx + 10, ty + 6), fill=(104, 104, 128, 255), outline=INK, width=2)
        # Shaded conical roof
        d.polygon([(x0 - 10, ty - 4), (tx, ty - roof_h), (x1 + 10, ty - 4)], fill=shade_color(roof_col, 0.85), outline=INK)
        d.polygon([(x0 - 8, ty - 4), (tx, ty - roof_h), (tx, ty - 4)], fill=shade_color(roof_col, 1.12))
        d.line([(x0 - 10, ty - 4), (tx, ty - roof_h), (x1 + 10, ty - 4), (x0 - 10, ty - 4)], fill=INK, width=3)
        # Fluttering golden banner
        d.line([(tx, ty - roof_h), (tx, ty - roof_h - 36)], fill=INK, width=3)
        d.polygon([(tx, ty - roof_h - 36), (tx + 36, ty - roof_h - 26), (tx + 26, ty - roof_h - 19), (tx + 34, ty - roof_h - 12), (tx, ty - roof_h - 10)], fill=(244, 198, 72, 255), outline=INK)

    # Curtain wall with merlons
    d.rectangle((476, 296, 804, 412), fill=(76, 78, 102, 255), outline=INK, width=3)
    for bx in range(482, 796, 22):
        d.rectangle((bx, 282, bx + 14, 298), fill=(96, 98, 122, 255), outline=INK, width=2)

    # Outer & inner flanking towers + grand central keep
    draw_castle_tower(446, 284, 52, 412, (46, 98, 178), 68)
    draw_castle_tower(834, 284, 52, 412, (46, 98, 178), 68)
    draw_castle_tower(508, 232, 64, 412, (186, 52, 52), 78)
    draw_castle_tower(772, 232, 64, 412, (186, 52, 52), 78)
    draw_castle_tower(640, 182, 118, 412, (44, 96, 184), 98)

    # Grand arched glowing bastion gatehouse
    d.chord((608, 342, 672, 424), start=180, end=360, fill=(38, 32, 46, 255), outline=INK, width=4)
    d.rectangle((608, 382, 672, 412), fill=(38, 32, 46, 255), outline=INK, width=4)
    draw_glow(img, 640, 386, 42, (255, 192, 82), 0.72)

    # Glowing castle windows
    for wx, wy in [(620, 230), (660, 230), (620, 276), (660, 276), (508, 276), (772, 276)]:
        draw_glow(img, wx, wy, 22, (255, 206, 92), 0.80)
        d.rounded_rectangle((wx - 7, wy - 12, wx + 7, wy + 12), radius=5, fill=(255, 238, 156, 255), outline=INK, width=2)

    # Foreground rolling sunlit hills framing winding castle road
    d.polygon([(0, 484), (280, 434), (560, 486), (560, 720), (0, 720)], fill=(44, 88, 54, 255))
    d.polygon([(1280, 474), (960, 426), (690, 490), (690, 720), (1280, 720)], fill=(38, 78, 50, 255))
    d.polygon([(0, 560), (420, 514), (860, 518), (1280, 566), (1280, 720), (0, 720)], fill=(30, 62, 42, 255))

    # Winding golden-lit valley road leading toward the castle gate
    road = [(616, 412), (664, 412), (732, 536), (868, 720), (480, 720), (576, 534)]
    d.polygon(road, fill=(144, 114, 78, 235))
    d.polygon([(630, 412), (650, 412), (694, 540), (776, 720), (574, 720), (602, 540)], fill=(188, 152, 100, 218))

    # Foreground pine forest framing left & right margins
    for tx in list(range(24, 345, 42)) + list(range(935, 1265, 42)):
        ty = rng.uniform(534, 662)
        r = rng.uniform(34, 54)
        draw_pine_tree(d, tx, ty, r, ((22, 46, 36), (32, 66, 46), (52, 98, 60)))

    # Warm volumetric sunset rays
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    for ang_deg in (-34, -17, 15, 32):
        ang = math.radians(ang_deg)
        x1 = sun_x + math.sin(ang) * 820
        od.polygon([(sun_x - 22, sun_y), (sun_x + 22, sun_y), (x1 + 98, H), (x1 - 98, H)], fill=(255, 226, 146, 24))
    overlay = overlay.filter(ImageFilter.GaussianBlur(radius=22))
    img.alpha_composite(overlay)

    # Subtle bottom & corner vignette for crisp title UI legibility
    arr = np.array(img.convert("RGB"), dtype=np.float32)
    bot_fade = np.clip((t - 0.62) / 0.38, 0.0, 1.0)[:, :, None]
    arr = arr * (1.0 - bot_fade * 0.45)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGB")


# =============================================================================
# 5. MEDIEVAL FANTASY AUDIO SYNTHESIZER (5 BGM + 14 SFX, 16-bit PCM WAV)
# =============================================================================

SR = 22050


def save_wav(path: Path, samples: np.ndarray, sr: int = SR):
    path.parent.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(samples))) if samples.size else 1.0
    if peak > 0.96:
        samples = samples * (0.94 / peak)
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def midi_to_hz(note: float) -> float:
    return 440.0 * (2.0 ** ((note - 69.0) / 12.0))


def synth_note(
    freq: float,
    dur: float,
    timbre: str = "harp",
    vel: float = 0.6,
    sr: int = SR,
) -> np.ndarray:
    n = max(1, int(dur * sr))
    t = np.linspace(0.0, dur, n, endpoint=False, dtype=np.float64)
    if timbre == "harp":
        sig = (
            1.0 * np.sin(2 * np.pi * freq * t)
            + 0.42 * np.sin(2 * np.pi * freq * 2 * t) * np.exp(-t * 4.5)
            + 0.18 * np.sin(2 * np.pi * freq * 3 * t) * np.exp(-t * 7.0)
        )
        env = np.minimum(1.0, t / 0.008) * np.exp(-t * 2.8)
    elif timbre == "strings":
        vib = 1.0 + 0.004 * np.sin(2 * np.pi * 5.2 * t)
        phase = 2 * np.pi * np.cumsum(freq * vib) / sr
        sig = (
            0.7 * np.sin(phase)
            + 0.35 * np.sin(2 * phase)
            + 0.2 * np.sin(3 * phase)
            + 0.1 * np.sin(4 * phase)
        )
        atk = np.minimum(1.0, t / 0.14)
        rel = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.18))
        env = atk * rel
    elif timbre == "brass":
        phase = 2 * np.pi * freq * t
        sig = (
            0.75 * np.sin(phase)
            + 0.52 * np.sin(2 * phase)
            + 0.36 * np.sin(3 * phase)
            + 0.22 * np.sin(4 * phase)
            + 0.12 * np.sin(5 * phase)
        )
        atk = np.minimum(1.0, t / 0.045)
        rel = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.10))
        env = atk * rel * (0.75 + 0.25 * np.exp(-t * 2.5))
    elif timbre == "flute":
        vib = 1.0 + 0.005 * np.sin(2 * np.pi * 5.8 * t)
        phase = 2 * np.pi * np.cumsum(freq * vib) / sr
        sig = 0.9 * np.sin(phase) + 0.16 * np.sin(2 * phase)
        atk = np.minimum(1.0, t / 0.05)
        rel = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.08))
        env = atk * rel
    elif timbre == "bell":
        sig = (
            np.sin(2 * np.pi * freq * t)
            + 0.55 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 2.4)
            + 0.32 * np.sin(2 * np.pi * freq * 2.76 * t) * np.exp(-t * 3.8)
        )
        env = np.minimum(1.0, t / 0.006) * np.exp(-t * 1.9)
    else:
        sig = np.sin(2 * np.pi * freq * t)
        env = np.exp(-t * 4.0)
    return sig * env * vel


def add_note(buf: np.ndarray, start_s: float, wave_seg: np.ndarray, sr: int = SR):
    idx = int(start_s * sr)
    if idx >= len(buf):
        return
    end = min(len(buf), idx + len(wave_seg))
    buf[idx:end] += wave_seg[: end - idx]


def add_reverb(sig: np.ndarray, sr: int = SR, mix: float = 0.22) -> np.ndarray:
    """Lightweight lush hall reverb via multi-tap comb delays."""
    out = sig.copy()
    for delay_ms, gain in [(37, 0.38), (61, 0.28), (97, 0.20), (149, 0.14)]:
        d = int(sr * delay_ms / 1000.0)
        if d < len(sig):
            out[d:] += sig[:-d] * (gain * mix)
    return out


def make_drum_hit(kind: str = "timpani", sr: int = SR) -> np.ndarray:
    rng = np.random.default_rng(123)
    if kind == "timpani":
        dur = 0.38
        t = np.linspace(0, dur, int(sr * dur), endpoint=False)
        f = 115.0 * np.exp(-t * 8.0) + 54.0
        phase = 2 * np.pi * np.cumsum(f) / sr
        return (np.sin(phase) * np.exp(-t * 7.5) + rng.normal(0, 0.08, len(t)) * np.exp(-t * 26.0)) * 0.72
    elif kind == "snare":
        dur = 0.16
        t = np.linspace(0, dur, int(sr * dur), endpoint=False)
        noise = rng.normal(0, 1.0, len(t))
        b, a = signal.butter(2, [900 / (sr / 2), 4500 / (sr / 2)], btype="band")
        n_f = signal.lfilter(b, a, noise)
        body = np.sin(2 * np.pi * 185 * t) * np.exp(-t * 24.0)
        return (n_f * np.exp(-t * 19.0) * 0.42 + body * 0.35)
    else:
        dur = 0.09
        t = np.linspace(0, dur, int(sr * dur), endpoint=False)
        noise = rng.normal(0, 1.0, len(t))
        b, a = signal.butter(2, 4200 / (sr / 2), btype="high")
        return signal.lfilter(b, a, noise) * np.exp(-t * 36.0) * 0.16


def generate_bgm_tracks(audio_dir: Path):
    # 1. bgm.menu — Noble medieval harp & warm strings in D Dorian (12.8s seamless loop)
    beat = 0.40  # 150 BPM eighth-feel / 75 BPM gentle
    total_beats = 32
    dur = beat * total_beats
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    chords = [(50, 57, 62, 65), (48, 55, 60, 64), (46, 53, 58, 62), (48, 55, 60, 64)]  # Dm, C, Bb, C
    melody = [
        (0, 74, 2), (2, 76, 1), (3, 77, 1), (4, 79, 2), (6, 77, 2),
        (8, 76, 2), (10, 72, 2), (12, 74, 3), (15, 72, 1),
        (16, 70, 2), (18, 72, 1), (19, 74, 1), (20, 77, 2), (22, 76, 2),
        (24, 74, 2), (26, 72, 2), (28, 74, 4),
    ]
    for bar in range(4):
        ch = chords[bar]
        for n_note in ch:
            add_note(buf, bar * 8 * beat, synth_note(midi_to_hz(n_note), 8 * beat, "strings", 0.18))
        arp = [ch[0], ch[1], ch[2], ch[3], ch[2], ch[1], ch[3], ch[2]]
        for step, mn in enumerate(arp):
            add_note(buf, (bar * 8 + step) * beat, synth_note(midi_to_hz(mn + 12), 1.4, "harp", 0.28))
    for st, mn, ln in melody:
        add_note(buf, st * beat, synth_note(midi_to_hz(mn), ln * beat * 0.95, "flute", 0.30))
    buf = add_reverb(buf, mix=0.35)
    # Seamless loop crossfade edges
    fade = int(0.04 * SR)
    buf[:fade] *= np.linspace(0, 1, fade)
    buf[-fade:] *= np.linspace(1, 0, fade)
    save_wav(audio_dir / "bgm_menu.wav", buf)

    # 2. bgm.battle — Heroic driving medieval march (12.8s seamless loop)
    beat = 0.20  # 150 BPM eighth notes (64 steps = 12.8s)
    dur = beat * 64
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    timp = make_drum_hit("timpani")
    snare = make_drum_hit("snare")
    prog = [(45, 52, 57, 60), (41, 48, 53, 57), (43, 50, 55, 59), (45, 52, 57, 60)]  # Am, F, G, Am
    lead = [
        (0, 69, 3), (3, 72, 1), (4, 76, 2), (6, 74, 2), (8, 72, 2), (10, 71, 2), (12, 69, 4),
        (16, 65, 3), (19, 69, 1), (20, 72, 2), (22, 74, 2), (24, 76, 4), (28, 72, 4),
        (32, 71, 3), (35, 74, 1), (36, 79, 2), (38, 76, 2), (40, 74, 2), (42, 71, 2), (44, 74, 4),
        (48, 76, 2), (50, 74, 2), (52, 72, 2), (54, 71, 2), (56, 69, 6), (62, 67, 2),
    ]
    for bar in range(4):
        ch = prog[bar]
        for n_note in ch:
            add_note(buf, bar * 16 * beat, synth_note(midi_to_hz(n_note), 16 * beat, "strings", 0.16))
        for step in range(16):
            t_s = (bar * 16 + step) * beat
            if step in (0, 6, 8, 12):
                add_note(buf, t_s, timp * (0.65 if step == 0 else 0.45))
            if step in (4, 12, 14):
                add_note(buf, t_s, snare * 0.42)
            # Staccato bass ostinato
            if step % 2 == 0:
                add_note(buf, t_s, synth_note(midi_to_hz(ch[0]), beat * 1.4, "brass", 0.24))
    for st, mn, ln in lead:
        add_note(buf, st * beat, synth_note(midi_to_hz(mn), ln * beat * 0.92, "brass", 0.34))
    buf = add_reverb(buf, mix=0.25)
    buf[:fade] *= np.linspace(0, 1, fade)
    buf[-fade:] *= np.linspace(1, 0, fade)
    save_wav(audio_dir / "bgm_battle.wav", buf)

    # 3. bgm.boss — Intense ominous dark war-drums & brass theme (11.52s seamless loop)
    beat = 0.18
    dur = beat * 64
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    b_chords = [(40, 47, 52, 55), (41, 48, 53, 56), (43, 50, 55, 58), (39, 46, 51, 54)]  # Em, Fm, Gm, D#m dark tension
    b_lead = [
        (0, 64, 4), (4, 67, 2), (6, 66, 2), (8, 64, 4), (12, 63, 4),
        (16, 65, 4), (20, 68, 2), (22, 67, 2), (24, 65, 4), (28, 64, 4),
        (32, 67, 4), (36, 70, 2), (38, 69, 2), (40, 67, 4), (44, 65, 4),
        (48, 64, 2), (50, 63, 2), (52, 64, 4), (56, 71, 4), (60, 67, 4),
    ]
    for bar in range(4):
        ch = b_chords[bar]
        for n_note in ch:
            add_note(buf, bar * 16 * beat, synth_note(midi_to_hz(n_note), 16 * beat, "strings", 0.19))
        for step in range(16):
            t_s = (bar * 16 + step) * beat
            if step in (0, 3, 6, 8, 11, 14):
                add_note(buf, t_s, timp * (0.85 if step in (0, 8) else 0.55))
            if step in (4, 10, 12, 15):
                add_note(buf, t_s, snare * 0.52)
            add_note(buf, t_s, synth_note(midi_to_hz(ch[0] - 12), beat * 0.9, "brass", 0.22 if step % 2 == 0 else 0.14))
    for st, mn, ln in b_lead:
        add_note(buf, st * beat, synth_note(midi_to_hz(mn), ln * beat * 0.95, "brass", 0.36))
    buf = add_reverb(buf, mix=0.28)
    buf[:fade] *= np.linspace(0, 1, fade)
    buf[-fade:] *= np.linspace(1, 0, fade)
    save_wav(audio_dir / "bgm_boss.wav", buf)

    # 4. bgm.victory — Triumphant medieval fanfare (4.8s)
    dur = 4.8
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    fanfare = [
        (0.0, 62, 0.22), (0.24, 62, 0.22), (0.48, 62, 0.22),
        (0.72, 66, 0.45), (1.20, 69, 0.45), (1.68, 74, 1.40),
        (3.12, 73, 0.26), (3.40, 74, 1.30),
    ]
    for st, mn, ln in fanfare:
        add_note(buf, st, synth_note(midi_to_hz(mn), ln, "brass", 0.42))
        add_note(buf, st, synth_note(midi_to_hz(mn - 12), ln, "strings", 0.22))
    for mn in (50, 57, 62, 66, 74):
        add_note(buf, 1.68, synth_note(midi_to_hz(mn), 2.9, "strings", 0.18))
    add_note(buf, 1.68, synth_note(midi_to_hz(74), 2.4, "bell", 0.26))
    add_note(buf, 0.72, timp * 0.7)
    add_note(buf, 1.68, timp * 0.9)
    buf = add_reverb(buf, mix=0.36)
    save_wav(audio_dir / "bgm_victory.wav", buf)

    # 5. bgm.defeat — Somber minor lament (4.6s)
    dur = 4.6
    buf = np.zeros(int(dur * SR), dtype=np.float64)
    lament = [(0.0, 69, 0.8), (0.85, 67, 0.8), (1.70, 65, 0.9), (2.65, 64, 1.8)]
    for st, mn, ln in lament:
        add_note(buf, st, synth_note(midi_to_hz(mn), ln, "strings", 0.34))
        add_note(buf, st, synth_note(midi_to_hz(mn - 12), ln, "brass", 0.22))
    for mn in (45, 52, 57, 60):
        add_note(buf, 2.65, synth_note(midi_to_hz(mn), 1.9, "strings", 0.18))
    add_note(buf, 0.0, synth_note(midi_to_hz(57), 2.5, "bell", 0.22))
    buf = add_reverb(buf, mix=0.40)
    save_wav(audio_dir / "bgm_defeat.wav", buf)


def generate_sfx_tracks(audio_dir: Path):
    rng = np.random.default_rng(4242)

    def bp(sig_in: np.ndarray, lo: float, hi: float) -> np.ndarray:
        b, a = signal.butter(2, [lo / (SR / 2), min(0.98, hi / (SR / 2))], btype="band")
        return signal.lfilter(b, a, sig_in)

    def lp(sig_in: np.ndarray, cutoff: float) -> np.ndarray:
        b, a = signal.butter(2, min(0.98, cutoff / (SR / 2)), btype="low")
        return signal.lfilter(b, a, sig_in)

    # sfx.build — crisp wooden & stone thud + hammer tap
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    thud = np.sin(2 * np.pi * (140 * np.exp(-t * 14) + 55) * t) * np.exp(-t * 12) * 0.7
    tap = np.zeros_like(t)
    add_note(tap, 0.12, synth_note(520, 0.12, "bell", 0.35))
    add_note(tap, 0.22, synth_note(680, 0.14, "bell", 0.32))
    clack = bp(rng.normal(0, 1, len(t)), 400, 1800) * np.exp(-t * 28) * 0.38
    save_wav(audio_dir / "sfx_build.wav", thud + tap + clack)

    # sfx.upgrade — bright ascending heroic chime
    dur = 0.65
    buf = np.zeros(int(SR * dur))
    for i, hz in enumerate([523.25, 659.25, 783.99, 1046.5]):
        add_note(buf, i * 0.075, synth_note(hz, 0.38, "bell", 0.36))
    save_wav(audio_dir / "sfx_upgrade.wav", add_reverb(buf, mix=0.3))

    # sfx.sell — metallic gold coins clink
    dur = 0.48
    buf = np.zeros(int(SR * dur))
    for st, hz in [(0.0, 2240), (0.06, 2860), (0.13, 2520), (0.19, 3180)]:
        add_note(buf, st, synth_note(hz, 0.22, "bell", 0.30))
    save_wav(audio_dir / "sfx_sell.wav", buf)

    # sfx.arrow — taut bowstring twang + aerodynamic whoosh
    dur = 0.24
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    twang = np.sin(2 * np.pi * (280 * np.exp(-t * 10) + 120) * t) * np.exp(-t * 24) * 0.42
    whoosh = bp(rng.normal(0, 1, len(t)), 1400, 5200) * np.sin(np.pi * np.clip(t / 0.18, 0, 1)) * np.exp(-t * 10) * 0.55
    save_wav(audio_dir / "sfx_arrow.wav", twang + whoosh)

    # sfx.magic — crystalline arcane zap & shimmer
    dur = 0.36
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    f = 480 + 960 * np.exp(-t * 8.0) + 90 * np.sin(2 * np.pi * 24 * t)
    zap = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8.5) * 0.52
    sparkle = synth_note(1568, 0.28, "bell", 0.28)
    buf = zap.copy()
    add_note(buf, 0.03, sparkle)
    save_wav(audio_dir / "sfx_magic.wav", add_reverb(buf, mix=0.25))

    # sfx.cannon — deep black-powder boom + rumble
    dur = 0.68
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sub = np.sin(2 * np.pi * (125 * np.exp(-t * 9.0) + 36) * t) * np.exp(-t * 5.2) * 0.85
    blast = lp(rng.normal(0, 1, len(t)), 950) * np.exp(-t * 6.5) * 0.72
    crack = bp(rng.normal(0, 1, len(t)), 800, 3400) * np.exp(-t * 32.0) * 0.45
    save_wav(audio_dir / "sfx_cannon.wav", sub + blast + crack)

    # sfx.lightning — sharp electric crack + crackling arc
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    buzz = np.sign(np.sin(2 * np.pi * (140 + 420 * np.exp(-t * 14)) * t)) * 0.25
    crackle = bp(rng.normal(0, 1, len(t)), 1800, 7600) * (0.4 + 0.6 * (np.sin(2 * np.pi * 45 * t) > 0)) * np.exp(-t * 8.5) * 0.72
    save_wav(audio_dir / "sfx_lightning.wav", (buzz * np.exp(-t * 11) + crackle))

    # sfx.sword — crisp steel slash & clash
    dur = 0.28
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    slash = bp(rng.normal(0, 1, len(t)), 2200, 7200) * np.exp(-t * 18) * 0.55
    ring = (np.sin(2 * np.pi * 1680 * t) + 0.6 * np.sin(2 * np.pi * 2420 * t)) * np.exp(-t * 14) * 0.34
    save_wav(audio_dir / "sfx_sword.wav", slash + ring)

    # sfx.enemy_die — snappy fantasy defeat pop/grunt
    dur = 0.26
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    drop = np.sin(2 * np.pi * np.cumsum(290 * np.exp(-t * 11) + 72) / SR) * np.exp(-t * 11) * 0.58
    poof = bp(rng.normal(0, 1, len(t)), 400, 1800) * np.exp(-t * 18) * 0.35
    save_wav(audio_dir / "sfx_enemy_die.wav", drop + poof)

    # sfx.wave_start — resonant medieval war horn call
    dur = 1.15
    buf = np.zeros(int(SR * dur))
    add_note(buf, 0.0, synth_note(midi_to_hz(50), 0.34, "brass", 0.52))
    add_note(buf, 0.32, synth_note(midi_to_hz(57), 0.78, "brass", 0.58))
    add_note(buf, 0.32, synth_note(midi_to_hz(45), 0.78, "brass", 0.35))
    save_wav(audio_dir / "sfx_wave_start.wav", add_reverb(buf, mix=0.35))

    # sfx.life_lost — heavy warning gong + descending alert
    dur = 0.78
    buf = np.zeros(int(SR * dur))
    add_note(buf, 0.0, synth_note(midi_to_hz(52), 0.35, "brass", 0.52))
    add_note(buf, 0.22, synth_note(midi_to_hz(46), 0.52, "brass", 0.58))
    add_note(buf, 0.0, synth_note(196.0, 0.74, "bell", 0.44))
    save_wav(audio_dir / "sfx_life_lost.wav", add_reverb(buf, mix=0.32))

    # sfx.meteor — fiery whistling descent + colossal impact explosion
    dur = 1.15
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    whistle_mask = (t < 0.38).astype(np.float64)
    wf = 1380 - 940 * np.clip(t / 0.38, 0, 1)
    whistle = np.sin(2 * np.pi * np.cumsum(wf) / SR) * whistle_mask * np.sin(np.pi * np.clip(t / 0.38, 0, 1)) * 0.36
    imp_t = np.maximum(0.0, t - 0.34)
    imp_m = (t >= 0.34).astype(np.float64)
    boom = np.sin(2 * np.pi * (110 * np.exp(-imp_t * 6.5) + 32) * imp_t) * np.exp(-imp_t * 3.8) * imp_m * 0.90
    fire = lp(rng.normal(0, 1, len(t)), 1400) * np.exp(-imp_t * 4.5) * imp_m * 0.78
    save_wav(audio_dir / "sfx_meteor.wav", whistle + boom + fire)

    # sfx.reinforcements — rousing bugle triad + marching boots
    dur = 0.92
    buf = np.zeros(int(SR * dur))
    for st, mn, ln in [(0.0, 60, 0.16), (0.16, 64, 0.16), (0.32, 67, 0.18), (0.50, 72, 0.38)]:
        add_note(buf, st, synth_note(midi_to_hz(mn), ln, "brass", 0.45))
    timp = make_drum_hit("timpani")
    add_note(buf, 0.16, timp * 0.45)
    add_note(buf, 0.50, timp * 0.55)
    save_wav(audio_dir / "sfx_reinforcements.wav", add_reverb(buf, mix=0.28))

    # sfx.ui_click — crisp tactile wooden/parchment button click
    dur = 0.08
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    click = np.sin(2 * np.pi * (920 * np.exp(-t * 38) + 420) * t) * np.exp(-t * 58) * 0.65
    wood = bp(rng.normal(0, 1, len(t)), 1200, 3600) * np.exp(-t * 72) * 0.25
    save_wav(audio_dir / "sfx_ui_click.wav", click + wood)


# =============================================================================
# 6. MANIFESTS & CREDITS
# =============================================================================

IMAGE_MANIFEST: Dict[str, str] = {
    # Maps & Title
    "map.map_01": "/assets/maps/map_01.png",
    "map.map_02": "/assets/maps/map_02.png",
    "map.map_03": "/assets/maps/map_03.png",
    "map.map_04": "/assets/maps/map_04.png",
    "map.map_05": "/assets/maps/map_05.png",
    "map.endless": "/assets/maps/endless.png",
    "ui.title_bg": "/assets/ui/title_bg.png",
    # Towers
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
    # Units & Heroes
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
    # Projectiles
    "proj.arrow": "/assets/projectiles/arrow.png",
    "proj.venom_arrow": "/assets/projectiles/venom_arrow.png",
    "proj.magic_bolt": "/assets/projectiles/magic_bolt.png",
    "proj.frost_bolt": "/assets/projectiles/frost_bolt.png",
    "proj.cannonball": "/assets/projectiles/cannonball.png",
    "proj.lightning": "/assets/projectiles/lightning.png",
    "proj.meteor": "/assets/projectiles/meteor.png",
    # Icons
    "icon.reinforcements": "/assets/icons/reinforcements.png",
    "icon.meteor_strike": "/assets/icons/meteor_strike.png",
    "icon.gold": "/assets/icons/gold.png",
    "icon.heart": "/assets/icons/heart.png",
    "icon.star": "/assets/icons/star.png",
    "icon.shield": "/assets/icons/shield.png",
    "icon.skull": "/assets/icons/skull.png",
}

AUDIO_MANIFEST: Dict[str, str] = {
    # BGM
    "bgm.menu": "/assets/audio/bgm_menu.wav",
    "bgm.battle": "/assets/audio/bgm_battle.wav",
    "bgm.boss": "/assets/audio/bgm_boss.wav",
    "bgm.victory": "/assets/audio/bgm_victory.wav",
    "bgm.defeat": "/assets/audio/bgm_defeat.wav",
    # SFX
    "sfx.build": "/assets/audio/sfx_build.wav",
    "sfx.upgrade": "/assets/audio/sfx_upgrade.wav",
    "sfx.sell": "/assets/audio/sfx_sell.wav",
    "sfx.arrow": "/assets/audio/sfx_arrow.wav",
    "sfx.magic": "/assets/audio/sfx_magic.wav",
    "sfx.cannon": "/assets/audio/sfx_cannon.wav",
    "sfx.lightning": "/assets/audio/sfx_lightning.wav",
    "sfx.sword": "/assets/audio/sfx_sword.wav",
    "sfx.enemy_die": "/assets/audio/sfx_enemy_die.wav",
    "sfx.wave_start": "/assets/audio/sfx_wave_start.wav",
    "sfx.life_lost": "/assets/audio/sfx_life_lost.wav",
    "sfx.meteor": "/assets/audio/sfx_meteor.wav",
    "sfx.reinforcements": "/assets/audio/sfx_reinforcements.wav",
    "sfx.ui_click": "/assets/audio/sfx_ui_click.wav",
}


def save_png(img: Image.Image, rel_asset_path: str):
    out_path = ASSETS_DIR / rel_asset_path.removeprefix("/assets/")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG", optimize=True)


def write_manifests_and_credits():
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    (ASSETS_DIR / "manifest.json").write_text(
        json.dumps(IMAGE_MANIFEST, indent=2) + "\n", encoding="utf-8"
    )
    (ASSETS_DIR / "audio-manifest.json").write_text(
        json.dumps(AUDIO_MANIFEST, indent=2) + "\n", encoding="utf-8"
    )

    lines = [
        "# Kingdom Bastion TD — Assets Credits & Licenses",
        "",
        "## Sourcing Note",
        "- External network downloads (e.g., Kenney.nl, OpenGameArt, Game-icons.net) were unavailable inside the offline build sandbox.",
        "- All 59 visual assets and 19 audio tracks were therefore procedurally generated in-repo by `tools/generate-assets.py` specifically for **Kingdom Bastion TD** in a cohesive Stylized Medieval Fantasy 2D (Top-Down 3/4) palette inspired by classic tower defense art.",
        "- **License**: Original project assets — **CC0 1.0 Universal (Public Domain Dedication)** / MIT compatible with the Kingdom Bastion TD repository. Free for commercial and non-commercial use with zero third-party restrictions.",
        "",
        "## Visual Assets (`apps/client/public/assets/manifest.json`)",
        "| Asset Key | Path | Dimensions / Format | Origin & License |",
        "| :--- | :--- | :--- | :--- |",
    ]
    for key, rel in IMAGE_MANIFEST.items():
        fp = ASSETS_DIR / rel.removeprefix("/assets/")
        dims = "N/A"
        if fp.exists():
            with Image.open(fp) as im:
                dims = f"{im.width}x{im.height} {im.mode} PNG"
        lines.append(f"| `{key}` | `{rel}` | {dims} | Generated via `tools/generate-assets.py` (CC0 1.0) |")

    lines += [
        "",
        "## Audio Assets (`apps/client/public/assets/audio-manifest.json`)",
        "| Audio Key | Path | Format & Duration | Origin & License |",
        "| :--- | :--- | :--- | :--- |",
    ]
    for key, rel in AUDIO_MANIFEST.items():
        fp = ASSETS_DIR / rel.removeprefix("/assets/")
        info = "N/A"
        if fp.exists():
            with wave.open(str(fp), "rb") as wf:
                dur_s = wf.getnframes() / float(wf.getframerate())
                info = f"{wf.getframerate()}Hz 16-bit Mono WAV ({dur_s:.2f}s)"
        lines.append(f"| `{key}` | `{rel}` | {info} | Synthesized via `tools/generate-assets.py` (CC0 1.0) |")

    (ASSETS_DIR / "ASSETS_CREDITS.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def build_contact_sheets(scratch_dir: Path):
    """Generates quick visual review sheets in scratch_dir (outside repo) for QA inspection."""
    scratch_dir.mkdir(parents=True, exist_ok=True)

    # Checkerboard helper to verify true alpha transparency!
    def make_checker(w: int, h: int, cell: int = 16) -> Image.Image:
        yy, xx = np.mgrid[0:h, 0:w]
        chk = ((xx // cell) + (yy // cell)) % 2
        bg = np.where(chk[:, :, None] == 0, [58, 66, 78], [44, 50, 60]).astype(np.uint8)
        return Image.fromarray(bg, mode="RGB").convert("RGBA")

    # 1. Towers sheet (7x3 grid)
    t_keys = [k for k in IMAGE_MANIFEST if k.startswith("tower.")]
    tw, th = 148, 160
    sheet = make_checker(tw * 7, th * 3)
    d = ImageDraw.Draw(sheet)
    for idx, k in enumerate(t_keys):
        r, c = divmod(idx, 7)
        im = Image.open(ASSETS_DIR / IMAGE_MANIFEST[k].removeprefix("/assets/")).convert("RGBA")
        sheet.alpha_composite(im, (c * tw + 10, r * th + 6))
        d.text((c * tw + 8, r * th + 138), k.removeprefix("tower."), fill=(240, 240, 240, 255))
    sheet.convert("RGB").save(scratch_dir / "review_towers.png")

    # 2. Units, Projectiles & Icons sheet
    u_keys = [k for k in IMAGE_MANIFEST if k.startswith(("enemy.", "hero.", "ally.", "proj.", "icon."))]
    uw, uh = 132, 146
    cols = 8
    rows = math.ceil(len(u_keys) / cols)
    sheet2 = make_checker(uw * cols, uh * rows)
    d2 = ImageDraw.Draw(sheet2)
    for idx, k in enumerate(u_keys):
        r, c = divmod(idx, cols)
        im = Image.open(ASSETS_DIR / IMAGE_MANIFEST[k].removeprefix("/assets/")).convert("RGBA")
        if im.width > 116:
            im = im.resize((116, 116), Image.Resampling.LANCZOS)
        ox = c * uw + (uw - im.width) // 2
        oy = r * uh + (118 - im.height) // 2 + 4
        sheet2.alpha_composite(im, (ox, oy))
        d2.text((c * uw + 6, r * uh + 124), k.split(".")[1][:16], fill=(240, 240, 240, 255))
    sheet2.convert("RGB").save(scratch_dir / "review_units_icons.png")


def main():
    parser = argparse.ArgumentParser(description="Generate Kingdom Bastion TD assets")
    parser.add_argument("--towers", action="store_true")
    parser.add_argument("--units", action="store_true")
    parser.add_argument("--projectiles", action="store_true")
    parser.add_argument("--icons", action="store_true")
    parser.add_argument("--maps", action="store_true")
    parser.add_argument("--audio", action="store_true")
    parser.add_argument("--manifests", action="store_true")
    parser.add_argument("--review-dir", type=str, default="")
    args = parser.parse_args()

    run_all = not any([args.towers, args.units, args.projectiles, args.icons, args.maps, args.audio, args.manifests])

    if run_all or args.towers:
        print("Generating 21 tower sprites...")
        save_png(make_tower_slot(), IMAGE_MANIFEST["tower.slot"])
        for k in [k for k in IMAGE_MANIFEST if k.startswith("tower.archer_")]:
            save_png(make_archer_tower(k.split(".")[1]), IMAGE_MANIFEST[k])
        for k in [k for k in IMAGE_MANIFEST if k.startswith("tower.barracks_")]:
            save_png(make_barracks_tower(k.split(".")[1]), IMAGE_MANIFEST[k])
        for k in [k for k in IMAGE_MANIFEST if k.startswith("tower.mage_")]:
            save_png(make_mage_tower(k.split(".")[1]), IMAGE_MANIFEST[k])
        for k in [k for k in IMAGE_MANIFEST if k.startswith("tower.artillery_")]:
            save_png(make_artillery_tower(k.split(".")[1]), IMAGE_MANIFEST[k])

    if run_all or args.units:
        print("Generating 17 unit & hero sprites...")
        for k in [k for k in IMAGE_MANIFEST if k.startswith(("enemy.", "hero.", "ally."))]:
            save_png(make_unit_sprite(k), IMAGE_MANIFEST[k])

    if run_all or args.projectiles:
        print("Generating 7 projectile sprites...")
        for k in [k for k in IMAGE_MANIFEST if k.startswith("proj.")]:
            save_png(make_projectile(k), IMAGE_MANIFEST[k])

    if run_all or args.icons:
        print("Generating 7 UI icon sprites...")
        for k in [k for k in IMAGE_MANIFEST if k.startswith("icon.")]:
            save_png(make_icon(k), IMAGE_MANIFEST[k])

    if run_all or args.maps:
        print("Generating 6 biome maps + title splash background...")
        for mid in ("map_01", "map_02", "map_03", "map_04", "map_05", "endless"):
            save_png(make_biome_map(mid), IMAGE_MANIFEST[f"map.{mid}"])
        save_png(make_title_bg(), IMAGE_MANIFEST["ui.title_bg"])

    if run_all or args.audio:
        print("Synthesizing 5 BGM & 14 SFX WAV files...")
        audio_dir = ASSETS_DIR / "audio"
        generate_bgm_tracks(audio_dir)
        generate_sfx_tracks(audio_dir)

    if run_all or args.manifests:
        print("Writing manifest.json, audio-manifest.json, and ASSETS_CREDITS.md...")
        write_manifests_and_credits()

    if args.review_dir:
        build_contact_sheets(Path(args.review_dir))
        print(f"Review sheets written to {args.review_dir}")

    print("Done!")


if __name__ == "__main__":
    main()
