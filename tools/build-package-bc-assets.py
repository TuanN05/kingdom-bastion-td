#!/usr/bin/env python3
"""
Kingdom Bastion TD — Packages B + C Asset Pipeline
Processes `world_map_bg.jpg` and `ignis_and_landmarks.jpg`, generates the 4x-supersampled
articulated Ignis the Pyromancer hero rig, blazing fireball projectile, and soaring Fire Phoenix VFX,
and registers all new keys in `apps/client/public/assets/manifest.json`.

Strict output scope: apps/client/public/assets/**
"""

from __future__ import annotations

import importlib.util
import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent.parent
PAINTED_DIR = ROOT_DIR / "assets-packs" / "painted-art"
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"
UI_DIR = ASSETS_DIR / "ui"
PORTRAITS_DIR = ASSETS_DIR / "portraits"
LANDMARKS_DIR = ASSETS_DIR / "landmarks"
HEROES_DIR = ASSETS_DIR / "heroes"
UNITS_DIR = ASSETS_DIR / "units"
PROJ_DIR = ASSETS_DIR / "projectiles"

# Reuse proven chroma-key & painterly shading helpers from our existing tools
def _load_module(name: str, rel_path: str):
    spec = importlib.util.spec_from_file_location(name, ROOT_DIR / rel_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


bto = _load_module("bto", "tools/build-tower-overhaul.py")
bho = _load_module("bho", "tools/build-hero-overhaul.py")

INK = bho.INK
chaikin_smooth = bho.chaikin_smooth
fill_linear_grad_mask = bho.fill_linear_grad_mask
add_glow = bho.add_glow
finalize_painterly_part = bho.finalize_painterly_part


# =============================================================================
# 1. World Map, Ignis Portrait & 3 Hand-Painted Landmarks
# =============================================================================

def trim_white_border(img_rgb: Image.Image, thresh: int = 242) -> Image.Image:
    """Trims surrounding pure-white card margins cleanly from a square portrait quadrant."""
    arr = np.array(img_rgb.convert("RGB"))
    non_white = np.any(arr < thresh, axis=2)
    ys, xs = np.where(non_white)
    if len(ys) == 0:
        return img_rgb
    # Inset 2px to avoid any JPEG edge fringe
    y0, y1 = min(arr.shape[0] - 1, int(ys.min()) + 2), max(1, int(ys.max()) - 1)
    x0, x1 = min(arr.shape[1] - 1, int(xs.min()) + 2), max(1, int(xs.max()) - 1)
    return img_rgb.crop((x0, y0, x1, y1))


def build_world_map_portrait_and_landmarks():
    for d in (UI_DIR, PORTRAITS_DIR, LANDMARKS_DIR):
        d.mkdir(parents=True, exist_ok=True)

    # 1. Illustrated Continent World Map (1280x720)
    wm_src = Image.open(PAINTED_DIR / "world_map_bg.jpg").convert("RGB")
    wm_1280 = wm_src.resize((1280, 720), Image.Resampling.LANCZOS)
    wm_1280.save(UI_DIR / "world_map_bg.png", format="PNG", optimize=True)

    # 2. Split ignis_and_landmarks.jpg (2x2)
    grid = bto.split_grid(Image.open(PAINTED_DIR / "ignis_and_landmarks.jpg").convert("RGB"), 2, 2, margin=4)

    # TL: portrait.ignis (256x256, trimmed cleanly of white margins!)
    ignis_p = trim_white_border(grid[0][0], thresh=240).resize((256, 256), Image.Resampling.LANCZOS)
    ignis_p.save(PORTRAITS_DIR / "ignis.png", format="PNG", optimize=True)

    # TR: landmark.scout_windmill (160x160 RGBA — catch pure-white gaps inside ladder/sail struts while keeping cream canvas!)
    windmill = bto.extract_transparent_from_white(
        grid[0][1], dist_thresh=42, sat_thresh=24,
        catch_interior_pure_white=True, interior_min_lum=247.0, interior_max_sat=6.0,
    )
    bto.fit_rgba_square(windmill, out_size=160, fill_ratio=0.92, bottom_pad_ratio=0.04).save(
        LANDMARKS_DIR / "scout_windmill.png", format="PNG", optimize=True
    )

    # BL: landmark.royal_ballista (160x160 RGBA — catch pure-white gaps between bowstring & frame!)
    ballista = bto.extract_transparent_from_white(
        grid[1][0], dist_thresh=44, sat_thresh=26,
        catch_interior_pure_white=True, interior_min_lum=245.0, interior_max_sat=8.0,
    )
    bto.fit_rgba_square(ballista, out_size=160, fill_ratio=0.92, bottom_pad_ratio=0.05).save(
        LANDMARKS_DIR / "royal_ballista.png", format="PNG", optimize=True
    )

    # BR: landmark.rune_shrine (160x160 RGBA)
    shrine = bto.extract_transparent_from_white(grid[1][1], dist_thresh=44, sat_thresh=26)
    bto.fit_rgba_square(shrine, out_size=160, fill_ratio=0.92, bottom_pad_ratio=0.04).save(
        LANDMARKS_DIR / "rune_shrine.png", format="PNG", optimize=True
    )


# =============================================================================
# 2. HERO #3 — IGNIS THE PYROMANCER (Articulated 4x Supersampled Rig)
# =============================================================================

def paint_ignis_body() -> Image.Image:
    """128x128 (drawn at 512x512): Ember-orange hooded cloak, dark tousled hair, glowing molten eyes, gilded bronze gorget & scorched crimson pyromancer robe."""
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # 1. Scorched dark-crimson & gold pyromancer tunic torso (exact anchor match to Roland/Lyra!)
    torso = chaikin_smooth([(180, 260), (262, 250), (340, 262), (328, 438), (260, 472), (188, 438)], 2)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(torso, fill=255),
        (146, 44, 32), (52, 16, 18), (196, 264), (332, 460),
        outline_pts=torso, outline_w=8, spec_pt=(238, 304, 62, 0.34),
    )
    # Fiery ember-orange inner vest V-panel + ornate gilded gold rune trim
    vest = [(214, 272), (312, 272), (294, 412), (262, 436), (228, 412)]
    fill_linear_grad_mask(img, lambda md: md.polygon(vest, fill=255), (236, 108, 32), (124, 34, 16), (220, 274), (300, 428), outline_pts=vest, outline_w=6)
    d = ImageDraw.Draw(img)
    d.line([(216, 278), (262, 392), (308, 278)], fill=(248, 204, 84, 255), width=8)
    # Scorched dark leather sash belt with glowing amber ember buckle
    belt = [(186, 386), (334, 386), (330, 418), (190, 418)]
    fill_linear_grad_mask(img, lambda md: md.polygon(belt, fill=255), (96, 52, 34), (44, 22, 16), (188, 386), (332, 418), outline_pts=belt, outline_w=6)
    add_glow(img, 262, 402, 24, (255, 162, 36), 0.70)
    d = ImageDraw.Draw(img)
    d.polygon([(262, 382), (284, 402), (262, 422), (240, 402)], fill=(255, 206, 76, 255), outline=INK)

    # 2. Ember-Orange Shoulder Mantle + Sculpted Gilded Bronze Gorget & Twin Round Clasps (matches portrait.ignis 1:1!)
    mantle = chaikin_smooth([(132, 276), (168, 236), (262, 244), (356, 242), (384, 286), (348, 326), (262, 334), (166, 324)], 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(mantle, fill=255),
        (246, 122, 36), (138, 42, 18), (154, 240), (368, 328),
        outline_pts=mantle, outline_w=8, spec_pt=(216, 264, 58, 0.44),
    )
    # Ornate golden mantle rim & twin gilded bronze round clasps!
    d = ImageDraw.Draw(img)
    d.line(chaikin_smooth([(146, 308), (210, 324), (262, 328), (318, 322), (370, 294)], 2, closed=False), fill=(248, 204, 82, 255), width=8)
    for cx, cy in [(204, 294), (324, 290)]:
        cbox = (cx - 22, cy - 22, cx + 22, cy + 22)
        fill_linear_grad_mask(img, lambda md, b=cbox: md.ellipse(b, fill=255), (255, 222, 98), (158, 96, 24), (cx - 18, cy - 18), (cx + 18, cy + 18), outline_box=cbox, outline_kind="ellipse", outline_w=6)

    # 3. Draped Fiery Ember-Orange Pyromancer Hood (Chaikin smooth cowl matching portrait!)
    hood_outer = chaikin_smooth([
        (164, 266), (134, 202), (138, 118), (176, 56), (238, 20), (294, 26),
        (348, 66), (370, 134), (354, 214), (306, 266), (236, 276), (192, 272),
    ], 4)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(hood_outer, fill=255),
        (250, 132, 42), (136, 38, 16), (190, 32), (356, 254),
        outline_pts=hood_outer, outline_w=9, spec_pt=(234, 66, 68, 0.42),
    )
    # Deep shadowed hood interior framing face
    hood_cav = chaikin_smooth([(190, 224), (182, 146), (212, 74), (276, 64), (336, 94), (348, 168), (322, 234), (252, 248)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(hood_cav, fill=255), (42, 16, 14), (72, 26, 18), (210, 74), (332, 234), outline_w=0)
    # Golden fiery hood rim trim
    d = ImageDraw.Draw(img)
    d.line(chaikin_smooth([(222, 48), (288, 52), (344, 92), (358, 158), (342, 226)], 3, closed=False), fill=(252, 208, 86, 245), width=8, joint="curve")

    # 4. Sharp Sculpted Face, Tousled Dark Hair & Blazing Molten Amber Eyes!
    face = chaikin_smooth([(202, 136), (218, 88), (282, 80), (338, 108), (344, 168), (318, 226), (274, 240), (222, 216)], 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(face, fill=255),
        (244, 194, 158), (176, 114, 82), (220, 96), (338, 232),
        outline_pts=face, outline_w=6, spec_pt=(264, 134, 42, 0.34),
    )
    # Tousled spiky dark-brown pyromancer bangs (matches portrait.ignis!)
    hair = chaikin_smooth([
        (194, 162), (206, 96), (254, 72), (316, 78), (358, 104),
        (338, 128), (314, 106), (286, 126), (260, 106), (234, 130), (214, 168),
    ], 2)
    fill_linear_grad_mask(img, lambda md: md.polygon(hair, fill=255), (86, 52, 34), (32, 18, 14), (220, 74), (350, 134), outline_pts=hair, outline_w=6)

    # Blazing Molten Amber-Gold Eyes + fierce furrowed brows!
    for ex, tilt in [(258, 1), (312, -1)]:
        add_glow(img, ex, 158, 26, (255, 174, 34), 0.88)
        d = ImageDraw.Draw(img)
        eye_p = [(ex - 16, 157 - 3 * tilt), (ex + 1, 149), (ex + 16, 157 + 3 * tilt), (ex + 1, 165)]
        d.polygon(eye_p, fill=(255, 212, 62, 255), outline=INK)
        d.line([(ex - 18, 153 - 3 * tilt), (ex + 1, 147), (ex + 18, 153 + 3 * tilt)], fill=INK, width=6)
        d.ellipse((ex - 4, 153, ex + 5, 161), fill=(255, 252, 216, 255))
    d = ImageDraw.Draw(img)
    d.line([(236, 134), (276, 145)], fill=(44, 24, 16, 255), width=10)
    d.line([(294, 145), (332, 132)], fill=(44, 24, 16, 255), width=10)
    # Determined firm mouth + subtle warm nose bridge
    d.line([(292, 156), (304, 178), (290, 184)], fill=(156, 98, 68, 255), width=5)
    d.line([(268, 204), (304, 202)], fill=(154, 88, 66, 255), width=6)

    return finalize_painterly_part(img, (128, 128), outline_px=5, seed=301)


def paint_ignis_cape() -> Image.Image:
    """128x128: Flowing ember-orange & charred-crimson pyromancer cloak, clasp at (86, 28)."""
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    cloak = chaikin_smooth([
        (352, 98), (382, 138), (320, 384), (236, 424),
        (168, 464), (104, 428), (44, 446), (86, 304), (192, 176), (296, 110),
    ], 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(cloak, fill=255),
        (246, 118, 34), (92, 22, 18), (324, 114), (72, 448),
        outline_pts=cloak, outline_w=8, spec_pt=(264, 198, 88, 0.36),
    )
    # Charred crimson shadow fold + glowing gold ember hem
    fold = [(308, 148), (222, 304), (132, 428), (174, 442), (258, 314), (338, 158)]
    fill_linear_grad_mask(img, lambda md: md.polygon(fold, fill=255), (124, 30, 18), (58, 14, 16), (308, 148), (144, 430), outline_w=0)
    d = ImageDraw.Draw(img)
    d.line([(58, 432), (108, 418), (168, 450), (234, 412), (308, 376)], fill=(252, 198, 68, 240), width=11, joint="curve")
    clasp = (324, 96, 364, 136)
    fill_linear_grad_mask(img, lambda md: md.ellipse(clasp, fill=255), (255, 222, 96), (162, 98, 22), (326, 98), (362, 134), outline_box=clasp, outline_kind="ellipse", outline_w=6)
    return finalize_painterly_part(img, (128, 128), outline_px=5, seed=302)


def paint_ignis_leg() -> Image.Image:
    """48x64 (drawn at 192x256): Dark iron-and-bronze pyromancer boot, hip pivot at (24, 10)."""
    W, H = 192, 256
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    thigh = [(62, 20), (128, 20), (126, 120), (64, 120)]
    fill_linear_grad_mask(img, lambda md: md.polygon(thigh, fill=255), (108, 34, 28), (44, 14, 16), (62, 20), (128, 120), outline_pts=thigh, outline_w=7)
    boot = [(58, 108), (132, 108), (136, 182), (172, 214), (168, 238), (52, 238)]
    fill_linear_grad_mask(img, lambda md: md.polygon(boot, fill=255), (92, 74, 72), (36, 28, 32), (60, 112), (168, 236), outline_pts=boot, outline_w=8, spec_pt=(96, 152, 34, 0.35))
    cuff = [(54, 102), (138, 102), (136, 126), (56, 126)]
    fill_linear_grad_mask(img, lambda md: md.polygon(cuff, fill=255), (242, 182, 76), (134, 78, 22), (56, 102), (136, 126), outline_pts=cuff, outline_w=6)
    return finalize_painterly_part(img, (48, 64), outline_px=4, seed=303)


def paint_ignis_staff() -> Image.Image:
    """96x128 (drawn at 384x512): Gnarled bronze fire-staff crowned with blazing molten flame cradle, grip at (48, 87) -> origin (0.50, 0.68)."""
    W, H = 384, 512
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # Radiant molten flame halo at staff crown (192, 112)
    add_glow(img, 192, 112, 112, (255, 118, 22), 0.92)
    add_glow(img, 192, 102, 64, (255, 224, 88), 0.85)

    # Gnarled dark-bronze twisted staff shaft from y=166 down to y=476
    shaft = [(174, 162), (210, 162), (206, 474), (178, 474)]
    fill_linear_grad_mask(img, lambda md: md.polygon(shaft, fill=255), (186, 124, 62), (68, 38, 22), (174, 162), (210, 474), outline_pts=shaft, outline_w=7)
    d = ImageDraw.Draw(img)
    # Spiral bronze wrap bands along shaft
    for wy in range(210, 440, 46):
        d.line([(174, wy), (210, wy + 18)], fill=(242, 186, 76, 230), width=7)
    # Pommel spike
    pom = [(176, 466), (208, 466), (192, 498)]
    fill_linear_grad_mask(img, lambda md: md.polygon(pom, fill=255), (242, 194, 78), (118, 68, 22), (176, 466), (208, 498), outline_pts=pom, outline_w=6)

    # Blazing sculpted flame tongues rising from cradle!
    flame_outer = chaikin_smooth([(192, 168), (140, 146), (132, 92), (164, 56), (192, 18), (224, 54), (254, 90), (244, 146)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(flame_outer, fill=255), (255, 188, 42), (228, 56, 16), (192, 22), (192, 168), outline_w=0)
    flame_core = chaikin_smooth([(192, 158), (162, 134), (166, 88), (192, 48), (220, 88), (222, 134)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(flame_core, fill=255), (255, 254, 212), (255, 182, 42), (192, 54), (192, 158), outline_w=0)

    # Twin curved golden-bronze gnarled fire-cradle claws clasping the flame (matches portrait.ignis!)
    claw_l = chaikin_smooth([(186, 184), (144, 164), (124, 118), (138, 76), (156, 108), (162, 146), (192, 158)], 2)
    claw_r = chaikin_smooth([(198, 184), (240, 164), (260, 118), (246, 76), (228, 108), (222, 146), (192, 158)], 2)
    fill_linear_grad_mask(img, lambda md: md.polygon(claw_l, fill=255), (246, 188, 76), (114, 62, 22), (124, 78), (192, 184), outline_pts=claw_l, outline_w=7)
    fill_linear_grad_mask(img, lambda md: md.polygon(claw_r, fill=255), (226, 162, 62), (96, 52, 18), (260, 78), (192, 184), outline_pts=claw_r, outline_w=7)

    # Bright rising embers
    d = ImageDraw.Draw(img)
    for ex, ey, er in [(146, 44, 6), (242, 48, 5), (192, 10, 5)]:
        d.ellipse((ex - er, ey - er, ex + er, ey + er), fill=(255, 242, 168, 240))

    return finalize_painterly_part(img, (96, 128), outline_px=3, rim_strength=0.14, seed=304)


def paint_ignis_memorial() -> Image.Image:
    """96x112 (drawn at 384x448): Glowing flaming fire-staff planted upright in scorched ember stone."""
    W, H = 384, 448
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    add_glow(img, 192, 210, 152, (255, 122, 24), 0.72)

    # Scorched volcanic basalt stone mound with glowing molten cracks
    stone = [(64, 378), (112, 316), (272, 316), (324, 378), (274, 412), (112, 412)]
    fill_linear_grad_mask(img, lambda md: md.polygon(stone, fill=255), (96, 78, 74), (42, 32, 36), (112, 316), (296, 412), outline_pts=stone, outline_w=8)
    d = ImageDraw.Draw(img)
    d.line([(122, 352), (186, 368), (156, 398)], fill=(255, 138, 34, 245), width=6)
    d.line([(260, 346), (206, 368), (242, 396)], fill=(255, 138, 34, 245), width=6)

    # Flaming staff planted upright
    staff = paint_ignis_staff().resize((264, 352), Image.Resampling.LANCZOS)
    img.alpha_composite(staff, ((W - staff.width) // 2, 18))

    d = ImageDraw.Draw(img)
    for mx, my, mr in [(112, 226, 7), (274, 206, 8), (138, 108, 6), (252, 98, 7)]:
        d.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=(255, 218, 96, 235))
    return img.resize((96, 112), Image.Resampling.LANCZOS)


# =============================================================================
# 3. PROJ.FIREBALL (64x64) & VFX.PHOENIX (192x160)
# =============================================================================

def paint_proj_fireball() -> Image.Image:
    """64x64 (drawn at 256x256): Blazing molten fireball pointing strictly RIGHT (0 deg)."""
    W = 256
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    add_glow(img, 166, 128, 88, (255, 102, 18), 0.94)
    # Streaming fiery tail tapering left
    tail_outer = chaikin_smooth([(24, 128), (78, 86), (168, 66), (228, 104), (228, 152), (168, 190), (78, 170)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(tail_outer, fill=255), (255, 162, 32), (218, 42, 14), (224, 128), (28, 128), outline_w=0)
    tail_mid = chaikin_smooth([(62, 128), (112, 96), (176, 84), (216, 112), (216, 144), (176, 172), (112, 160)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(tail_mid, fill=255), (255, 246, 152), (255, 134, 24), (212, 128), (64, 128), outline_w=0)
    # Blazing white-yellow molten core
    d = ImageDraw.Draw(img)
    d.ellipse((142, 100, 206, 156), fill=(255, 252, 224, 255))
    for ex, ey, er in [(42, 92, 6), (56, 166, 6), (92, 74, 5), (96, 184, 5)]:
        d.ellipse((ex - er, ey - er, ex + er, ey + er), fill=(255, 204, 72, 235))
    return img.resize((64, 64), Image.Resampling.LANCZOS)


def paint_vfx_phoenix() -> Image.Image:
    """192x160 (drawn at 768x640): Dramatic soaring blazing golden-crimson Fire Phoenix pointing strictly RIGHT (0 deg, ADD-friendly)."""
    W, H = 768, 640
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # Radiant molten aura behind wings & chest
    add_glow(img, 420, 320, 250, (255, 108, 18), 0.72)
    add_glow(img, 468, 320, 140, (255, 224, 88), 0.85)

    # Streaming molten golden-orange ribbon tail plumes trailing LEFT
    for pts, c0, c1 in [
        ([(420, 320), (264, 294), (124, 252), (38, 224), (132, 292), (262, 328), (410, 340)], (255, 212, 72), (224, 48, 16)),
        ([(420, 320), (264, 346), (124, 388), (38, 416), (132, 348), (262, 312), (410, 300)], (255, 212, 72), (224, 48, 16)),
        ([(420, 320), (242, 312), (82, 320), (14, 320), (88, 336), (244, 338), (420, 328)], (255, 248, 176), (255, 118, 22)),
    ]:
        sm = chaikin_smooth(pts, 3)
        fill_linear_grad_mask(img, lambda md, p=sm: md.polygon(p, fill=255), c0, c1, (420, 320), (30, 320), outline_w=0)

    # Sweeping outstretched fiery upper & lower Phoenix wings (scalloped feather tips!)
    for sign in (-1, 1):
        cy = 320.0
        wing_outer = chaikin_smooth([
            (462, cy + sign * 24),
            (414, cy + sign * 116),
            (310, cy + sign * 218),
            (208, cy + sign * 284),
            (242, cy + sign * 214),
            (178, cy + sign * 234),
            (226, cy + sign * 166),
            (164, cy + sign * 172),
            (256, cy + sign * 112),
            (366, cy + sign * 48),
        ], 2)
        fill_linear_grad_mask(
            img, lambda md, p=wing_outer: md.polygon(p, fill=255),
            (255, 216, 74), (224, 44, 14), (440, cy + sign * 30), (200, cy + sign * 276), outline_w=0,
        )
        # Bright inner golden-white wing bone & feather glow
        wing_inner = chaikin_smooth([
            (468, cy + sign * 18),
            (402, cy + sign * 92),
            (296, cy + sign * 178),
            (252, cy + sign * 198),
            (288, cy + sign * 132),
            (378, cy + sign * 52),
        ], 2)
        fill_linear_grad_mask(
            img, lambda md, p=wing_inner: md.polygon(p, fill=255),
            (255, 254, 216), (255, 164, 34), (464, cy + sign * 18), (252, cy + sign * 198), outline_w=0,
        )

    # Sleek blazing Phoenix torso, arched neck, sweeping fire crest & fierce beak pointing strictly RIGHT!
    body = chaikin_smooth([
        (352, 320), (434, 274), (554, 276), (646, 294), (722, 320),
        (646, 346), (554, 364), (434, 366),
    ], 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(body, fill=255),
        (255, 254, 224), (255, 132, 24), (620, 320), (356, 320), outline_w=0,
    )
    # Blazing golden head crest plumes sweeping back
    for c_pts in [
        [(626, 304), (546, 252), (504, 248), (566, 296)],
        [(626, 336), (546, 388), (504, 392), (566, 344)],
    ]:
        sm = chaikin_smooth(c_pts, 2)
        fill_linear_grad_mask(img, lambda md, p=sm: md.polygon(p, fill=255), (255, 244, 152), (242, 72, 18), (624, 320), (504, 248), outline_w=0)

    # Incandescent white-gold heart core + bright flying fire sparks
    d = ImageDraw.Draw(img)
    d.ellipse((446, 296, 566, 344), fill=(255, 255, 240, 245))
    d.polygon([(662, 308), (734, 320), (662, 332)], fill=(255, 252, 220, 255))
    for sx, sy, sr in [(196, 118, 9), (144, 206, 7), (196, 522, 9), (144, 434, 7), (610, 214, 8), (610, 426, 8), (334, 148, 7), (334, 492, 7)]:
        d.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=(255, 242, 164, 240))

    return img.resize((192, 160), Image.Resampling.LANCZOS)


# =============================================================================
# 4. Main Pipeline: Save, Register Manifest, Credits & Build Visual QA Sheet
# =============================================================================

def build_qa_sheet(scratch: Path):
    scratch.mkdir(parents=True, exist_ok=True)
    yy, xx = np.mgrid[0:660, 0:1120]
    bg = np.where((((xx // 16) + (yy // 16)) % 2)[:, :, None] == 0, [52, 60, 74], [34, 40, 52]).astype(np.uint8)
    sheet = Image.fromarray(bg, "RGB").convert("RGBA")
    d = ImageDraw.Draw(sheet)

    items = [
        ("portrait.ignis", PORTRAITS_DIR / "ignis.png", 170),
        ("landmark.scout_windmill", LANDMARKS_DIR / "scout_windmill.png", 160),
        ("landmark.royal_ballista", LANDMARKS_DIR / "royal_ballista.png", 160),
        ("landmark.rune_shrine", LANDMARKS_DIR / "rune_shrine.png", 160),
        ("vfx.phoenix", HEROES_DIR / "phoenix.png", 192),
        ("hero.ignis_body", HEROES_DIR / "ignis_body.png", 128),
        ("hero.ignis_cape", HEROES_DIR / "ignis_cape.png", 128),
        ("hero.ignis_leg", HEROES_DIR / "ignis_leg.png", 64),
        ("hero.ignis_staff", HEROES_DIR / "ignis_staff.png", 128),
        ("hero.ignis_memorial", HEROES_DIR / "ignis_memorial.png", 112),
        ("proj.fireball", PROJ_DIR / "fireball.png", 64),
    ]
    for idx, (label, path, max_sz) in enumerate(items):
        r, c = divmod(idx, 5)
        x0, y0 = c * 220 + 10, r * 212 + 10
        im = Image.open(path).convert("RGBA")
        im.thumbnail((max_sz, max_sz), Image.Resampling.LANCZOS)
        sheet.alpha_composite(im, (x0 + (200 - im.width) // 2, y0 + (180 - im.height) // 2))
        d.text((x0 + 8, y0 + 186), label, fill=(248, 236, 194, 255))

    # Also render Assembled Ignis right on the bottom-right tile (r=2, c=1..3)!
    ax, ay, sc = 420, 540, 0.56
    def p_sc(fn: str, cx: float, cy: float, s: float, ox: float = 0.5, oy: float = 0.5, rot: float = 0.0):
        sp = Image.open(HEROES_DIR / fn).convert("RGBA")
        nw, nh = max(1, int(round(sp.width * s))), max(1, int(round(sp.height * s)))
        sp = sp.resize((nw, nh), Image.Resampling.LANCZOS)
        if abs(rot) > 0.01:
            pad = max(nw, nh)
            tmp = Image.new("RGBA", (pad * 2, pad * 2), (0, 0, 0, 0))
            tmp.alpha_composite(sp, (pad - int(nw * ox), pad - int(nh * oy)))
            tmp = tmp.rotate(-rot, resample=Image.Resampling.BICUBIC)
            sheet.alpha_composite(tmp, (int(round(cx - pad)), int(round(cy - pad))))
        else:
            sheet.alpha_composite(sp, (int(round(cx - nw * ox)), int(round(cy - nh * oy))))

    seal = Image.open(ASSETS_DIR / "turrets" / "rune_seal.png").convert("RGBA").resize((84, 46), Image.Resampling.LANCZOS)
    sheet.alpha_composite(seal, (ax - 42, ay + 18))
    p_sc("ignis_cape.png", ax - 2, ay - 8, sc, ox=86/128, oy=28/128)
    p_sc("ignis_leg.png", ax - 7, ay + 16, sc, ox=0.5, oy=0.16, rot=6)
    p_sc("ignis_leg.png", ax + 7, ay + 16, sc, ox=0.5, oy=0.16, rot=-6)
    p_sc("ignis_body.png", ax, ay - 4, sc)
    p_sc("ignis_staff.png", ax + 22, ay + 8, sc * 0.96, ox=0.5, oy=0.68, rot=12)
    d.text((ax - 48, ay + 66), "Assembled Ignis Rig", fill=(255, 206, 92, 255))

    sheet.convert("RGB").save(scratch / "pkg_bc_assets_qa.png")


def main():
    for d in (UI_DIR, PORTRAITS_DIR, LANDMARKS_DIR, HEROES_DIR, UNITS_DIR, PROJ_DIR):
        d.mkdir(parents=True, exist_ok=True)

    print("1/4 Extracting world_map_bg, portrait.ignis, and 3 hand-painted landmarks...")
    build_world_map_portrait_and_landmarks()

    print("2/4 Painting articulated Ignis the Pyromancer rig (5 parts + unit preview)...")
    ignis_body = paint_ignis_body()
    ignis_body.save(HEROES_DIR / "ignis_body.png", format="PNG", optimize=True)
    paint_ignis_cape().save(HEROES_DIR / "ignis_cape.png", format="PNG", optimize=True)
    paint_ignis_leg().save(HEROES_DIR / "ignis_leg.png", format="PNG", optimize=True)
    paint_ignis_staff().save(HEROES_DIR / "ignis_staff.png", format="PNG", optimize=True)
    paint_ignis_memorial().save(HEROES_DIR / "ignis_memorial.png", format="PNG", optimize=True)
    # 96x96 fallback preview portrait/icon at /assets/units/hero_ignis.png
    ignis_body.resize((96, 96), Image.Resampling.LANCZOS).save(UNITS_DIR / "hero_ignis.png", format="PNG", optimize=True)

    print("3/4 Painting proj.fireball (64x64) & vfx.phoenix (192x160)...")
    paint_proj_fireball().save(PROJ_DIR / "fireball.png", format="PNG", optimize=True)
    paint_vfx_phoenix().save(HEROES_DIR / "phoenix.png", format="PNG", optimize=True)

    print("4/4 Updating manifest.json, ASSETS_CREDITS.md & QA preview sheet...")
    m_path = ASSETS_DIR / "manifest.json"
    m = json.loads(m_path.read_text(encoding="utf-8"))
    sheets = m.pop("spritesheets")
    new_keys = {
        "ui.world_map_bg": "/assets/ui/world_map_bg.png",
        "portrait.ignis": "/assets/portraits/ignis.png",
        "landmark.scout_windmill": "/assets/landmarks/scout_windmill.png",
        "landmark.royal_ballista": "/assets/landmarks/royal_ballista.png",
        "landmark.rune_shrine": "/assets/landmarks/rune_shrine.png",
        "hero.ignis_body": "/assets/heroes/ignis_body.png",
        "hero.ignis_cape": "/assets/heroes/ignis_cape.png",
        "hero.ignis_leg": "/assets/heroes/ignis_leg.png",
        "hero.ignis_staff": "/assets/heroes/ignis_staff.png",
        "hero.ignis_memorial": "/assets/heroes/ignis_memorial.png",
        "hero.ignis": "/assets/units/hero_ignis.png",
        "proj.fireball": "/assets/projectiles/fireball.png",
        "vfx.phoenix": "/assets/heroes/phoenix.png",
    }
    m.update(new_keys)
    m["spritesheets"] = sheets
    m_path.write_text(json.dumps(m, indent=2) + "\n", encoding="utf-8")

    cred_path = ASSETS_DIR / "ASSETS_CREDITS.md"
    cred = cred_path.read_text(encoding="utf-8")
    if "world_map_bg" not in cred:
        cred = cred.replace(
            "`ui.title_bg` (`1280x720` sunset bastion splash art)",
            "`ui.title_bg` (`1280x720` sunset bastion splash art) and `ui.world_map_bg` (`1280x720` illustrated continent world map), `portrait.ignis`, 3 interactive map landmarks (`scout_windmill`, `royal_ballista`, `rune_shrine`), articulated Ignis the Pyromancer rig, `proj.fireball`, and `vfx.phoenix` (`tools/build-package-bc-assets.py`)",
        )
        cred_path.write_text(cred, encoding="utf-8")

    scratch = Path(r"C:\Users\Nguyen thai tuan\.gemini\antigravity\brain\22d78420-dc12-4b09-a66b-cfd55985797c\scratch")
    if scratch.parent.exists():
        build_qa_sheet(scratch)

    total_mb = sum(p.stat().st_size for p in ASSETS_DIR.rglob("*") if p.is_file()) / (1024 * 1024)
    wm_kb = (UI_DIR / "world_map_bg.png").stat().st_size / 1024
    print(f"Packages B+C assets complete! world_map_bg={wm_kb:.0f} KB, TOTAL assets = {total_mb:.2f} MB")


if __name__ == "__main__":
    main()
