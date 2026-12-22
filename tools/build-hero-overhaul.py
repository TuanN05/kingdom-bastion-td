#!/usr/bin/env python3
"""
Kingdom Bastion TD — Articulated Hand-Painted Hero Overhaul
Generates 13 ultra-crisp, 4x-supersampled painterly articulated hero parts matching
`portraits/sir_roland.png` and `portraits/lyra.png` 1:1, plus `vfx.hero_cleave` smear,
and registers them in `apps/client/public/assets/manifest.json`.

Strict output scope: apps/client/public/assets/**
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"
HEROES_DIR = ASSETS_DIR / "heroes"

INK = (27, 18, 12, 255)


# =============================================================================
# Painterly 4x Supersampling & Gradient Shading Engine
# =============================================================================

def clamp(v: float, lo: float = 0.0, hi: float = 255.0) -> int:
    return int(max(lo, min(hi, round(v))))


def chaikin_smooth(pts: Sequence[Tuple[float, float]], iterations: int = 3, closed: bool = True) -> List[Tuple[float, float]]:
    """Corner-cutting spline smoothing so hoods, pauldrons, hair & jawlines are silky hand-painted curves."""
    cur = list(pts)
    for _ in range(iterations):
        nxt: List[Tuple[float, float]] = []
        n = len(cur)
        limit = n if closed else n - 1
        if not closed:
            nxt.append(cur[0])
        for i in range(limit):
            p0 = cur[i]
            p1 = cur[(i + 1) % n]
            nxt.append((p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25))
            nxt.append((p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75))
        if not closed:
            nxt.append(cur[-1])
        cur = nxt
    return cur


def fbm_noise(h: int, w: int, seed: int = 11, octaves: Tuple[int, ...] = (10, 24, 52)) -> np.ndarray:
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


def fill_linear_grad_mask(
    canvas: Image.Image,
    mask_fn,
    c_start: Tuple[int, int, int],
    c_end: Tuple[int, int, int],
    p0: Tuple[float, float],
    p1: Tuple[float, float],
    outline_pts: Optional[Sequence[Tuple[float, float]]] = None,
    outline_box: Optional[Tuple[float, float, float, float]] = None,
    outline_kind: str = "poly",
    outline_w: int = 7,
    outline_col: Tuple[int, int, int, int] = INK,
    spec_pt: Optional[Tuple[float, float, float, float]] = None,
    c_spec: Tuple[int, int, int] = (255, 248, 226),
):
    """Paints a smooth directional linear-gradient + optional specular highlight into a crisp masked shape."""
    w, h = canvas.size
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    mask_fn(md)
    m_arr = np.array(mask, dtype=np.float32) / 255.0
    if m_arr.max() <= 0:
        return

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    l2 = max(1.0, dx * dx + dy * dy)
    t = np.clip(((xx - p0[0]) * dx + (yy - p0[1]) * dy) / l2, 0.0, 1.0)

    c0 = np.array(c_start, dtype=np.float32)
    c1 = np.array(c_end, dtype=np.float32)
    rgb = c0 * (1.0 - t[:, :, None]) + c1 * t[:, :, None]

    if spec_pt is not None:
        sx, sy, srad, sstr = spec_pt
        sd = np.hypot(xx - sx, yy - sy) / max(1.0, srad)
        sg = np.exp(-sd * sd * 1.8) * sstr
        rgb = rgb * (1.0 - sg[:, :, None]) + np.array(c_spec, dtype=np.float32) * sg[:, :, None]

    rgba = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), np.clip(m_arr * 255.0, 0, 255).astype(np.uint8)])
    canvas.alpha_composite(Image.fromarray(rgba, "RGBA"))

    if outline_w > 0:
        d = ImageDraw.Draw(canvas)
        if outline_kind == "poly" and outline_pts:
            pts = list(outline_pts)
            d.line(pts + [pts[0]], fill=outline_col, width=outline_w, joint="curve")
        elif outline_kind == "ellipse" and outline_box:
            d.ellipse(outline_box, outline=outline_col, width=outline_w)
        elif outline_kind == "rounded" and outline_box:
            d.rounded_rectangle(outline_box, radius=outline_w * 2, outline=outline_col, width=outline_w)


def add_glow(img: Image.Image, cx: float, cy: float, radius: float, rgb: Tuple[int, int, int], strength: float = 0.80):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for mult, am in [(1.0, 0.24), (0.64, 0.48), (0.32, 0.82)]:
        r = radius * mult
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(rgb[0], rgb[1], rgb[2], clamp(255 * strength * am)))
    img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(radius=max(4, radius * 0.24))))


def finalize_painterly_part(
    hi: Image.Image,
    target_size: Tuple[int, int],
    outline_px: int = 5,
    rim_strength: float = 0.22,
    texture_strength: float = 0.045,
    seed: int = 17,
) -> Image.Image:
    """Adds subtle painterly brush grain, warm top-left rim light, crisp outer espresso ink outline & Lanczos downscale."""
    w, h = hi.size
    arr = np.array(hi.convert("RGBA"), dtype=np.uint8)
    alpha = arr[:, :, 3]

    if texture_strength > 0:
        n = fbm_noise(h, w, seed=seed)
        delta = (n - 0.5) * 255.0 * texture_strength
        mask = (alpha > 140).astype(np.float32)[:, :, None]
        rgb = np.clip(arr[:, :, :3].astype(np.float32) + delta[:, :, None] * mask, 0, 255)
        arr[:, :, :3] = rgb.astype(np.uint8)

    if rim_strength > 0:
        af = (alpha > 160).astype(np.float32)
        shifted = np.zeros_like(af)
        off = max(3, w // 96)
        shifted[off:, off:] = af[:-off, :-off]
        rim = cv2.GaussianBlur(np.clip(af - shifted, 0, 1), (0, 0), sigmaX=max(1.2, w / 220.0)) * af
        rgb = arr[:, :, :3].astype(np.float32)
        warm = np.array([255.0, 244.0, 212.0], dtype=np.float32)
        rs = (rim * rim_strength)[:, :, None]
        arr[:, :, :3] = np.clip(rgb * (1.0 - rs) + warm * rs, 0, 255).astype(np.uint8)

    fg = Image.fromarray(arr, "RGBA")
    if outline_px > 0:
        solid = (alpha > 140).astype(np.uint8) * 255
        k = outline_px * 2 + 1
        dil = cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)), iterations=1)
        dil = cv2.GaussianBlur(dil, (3, 3), 0.7)
        stroke = np.zeros_like(arr)
        stroke[:, :, :3] = INK[:3]
        stroke[:, :, 3] = np.clip(dil.astype(np.float32) * 0.96, 0, 255).astype(np.uint8)
        fg = Image.alpha_composite(Image.fromarray(stroke, "RGBA"), fg)

    return fg.resize(target_size, Image.Resampling.LANCZOS)


# =============================================================================
# 1. SIR ROLAND — THE GOLDEN BASTION PALADIN (6 parts)
# =============================================================================

def paint_roland_body() -> Image.Image:
    """128x128 (drawn at 512x512): Heroic sculpted silver-gold Paladin plate, layered angled gothic pauldrons, royal circlet & noble bearded visage."""
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # 1. Far-right shoulder layered gothic pauldron (behind torso edge, angled cleanly outward)
    pr_lo = chaikin_smooth([(308, 286), (382, 274), (404, 326), (356, 356), (308, 336)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(pr_lo, fill=255), (176, 188, 206), (64, 74, 96), (314, 276), (398, 352), outline_pts=pr_lo, outline_w=7)
    pr_hi = chaikin_smooth([(298, 242), (376, 236), (408, 282), (374, 314), (306, 294)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(pr_hi, fill=255), (218, 228, 242), (82, 92, 114), (304, 238), (400, 310), outline_pts=pr_hi, outline_w=8, spec_pt=(340, 260, 34, 0.50))
    d = ImageDraw.Draw(img)
    d.line(chaikin_smooth([(316, 294), (368, 306), (402, 280)], 2, closed=False), fill=(242, 198, 78, 255), width=8)

    # 2. Broad Heroic V-Taper Silver-Steel Breastplate (proud unobstructed center chest!)
    torso = chaikin_smooth([(166, 256), (264, 246), (352, 258), (336, 408), (262, 434), (184, 408)], 2)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(torso, fill=255),
        (234, 242, 252), (84, 96, 120), (190, 254), (344, 424),
        outline_pts=torso, outline_w=9, spec_pt=(238, 296, 74, 0.58),
    )
    # Sculpted steel pectoral bevel & central chest ridge shading
    chest_shadow = [(264, 262), (344, 266), (332, 396), (264, 412)]
    fill_linear_grad_mask(img, lambda md: md.polygon(chest_shadow, fill=255), (156, 168, 192), (76, 86, 110), (264, 266), (344, 408), outline_w=0)
    d = ImageDraw.Draw(img)
    d.line([(264, 264), (264, 404)], fill=(252, 254, 255, 130), width=5)

    # 3. Sculpted Golden Waist Belt, Royal Blue Tabard & Layered Armored Tassets
    belt = [(178, 384), (340, 384), (336, 418), (182, 418)]
    fill_linear_grad_mask(img, lambda md: md.polygon(belt, fill=255), (252, 212, 92), (146, 94, 24), (184, 384), (338, 418), outline_pts=belt, outline_w=7)
    tabard = [(226, 414), (298, 414), (292, 470), (262, 484), (232, 470)]
    fill_linear_grad_mask(img, lambda md: md.polygon(tabard, fill=255), (58, 120, 232), (22, 52, 136), (228, 414), (296, 480), outline_pts=tabard, outline_w=7)
    d = ImageDraw.Draw(img)
    d.line([(236, 464), (262, 474), (288, 464)], fill=(246, 206, 86, 255), width=7)
    # Layered gothic steel-and-gold hip tassets flanking tabard
    for t_pts in [
        [(166, 406), (228, 414), (224, 466), (170, 452)],
        [(296, 414), (348, 406), (344, 452), (298, 466)],
    ]:
        fill_linear_grad_mask(img, lambda md, p=t_pts: md.polygon(p, fill=255), (214, 224, 238), (88, 98, 122), (174, 408), (344, 464), outline_pts=t_pts, outline_w=7)
        d = ImageDraw.Draw(img)
        d.line([t_pts[3], t_pts[2]], fill=(242, 198, 78, 255), width=6)

    # 4. Golden Breastplate V-Filigree & Proud Embossed Lion Medallion
    d = ImageDraw.Draw(img)
    d.line([(194, 268), (264, 376), (330, 270)], fill=(248, 208, 86, 255), width=11)
    d.line([(194, 268), (264, 376), (330, 270)], fill=INK, width=3)
    lion_box = (232, 290, 298, 356)
    fill_linear_grad_mask(img, lambda md: md.ellipse(lion_box, fill=255), (255, 228, 102), (168, 108, 22), (238, 294), (294, 352), outline_box=lion_box, outline_kind="ellipse", outline_w=6, spec_pt=(252, 306, 24, 0.62))
    d = ImageDraw.Draw(img)
    mane = [(265 + math.cos(k * math.pi / 8.0) * (27 if k % 2 == 0 else 18), 323 + math.sin(k * math.pi / 8.0) * (27 if k % 2 == 0 else 18)) for k in range(16)]
    d.polygon(mane, fill=(255, 214, 76, 255), outline=(122, 74, 16, 255))
    d.polygon([(254, 314), (276, 314), (274, 332), (265, 339), (256, 332)], fill=(255, 242, 152, 255), outline=(112, 66, 14, 255))

    # 5. Royal Cobalt Cape Mantle Collar + Angled 3/4 Sculpted Left Gothic Pauldron (cleanly framing shoulder!)
    collar = chaikin_smooth([(144, 242), (222, 232), (266, 264), (334, 238), (354, 264), (266, 286), (154, 272)], 2)
    fill_linear_grad_mask(img, lambda md: md.polygon(collar, fill=255), (68, 132, 244), (22, 54, 142), (160, 236), (344, 284), outline_pts=collar, outline_w=7)

    # Lower pauldron lame (angled outward-left)
    pl_lo = chaikin_smooth([(114, 316), (138, 276), (210, 292), (204, 344), (152, 362)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(pl_lo, fill=255), (192, 204, 222), (72, 82, 106), (124, 284), (206, 356), outline_pts=pl_lo, outline_w=8)
    # Upper sweeping gothic shoulder plate with beveled golden rim (leaves chest open!)
    pl_hi = chaikin_smooth([(104, 278), (136, 234), (198, 234), (224, 274), (198, 316), (134, 316)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(pl_hi, fill=255), (242, 248, 255), (96, 108, 134), (116, 238), (218, 314), outline_pts=pl_hi, outline_w=9, spec_pt=(154, 258, 38, 0.68))
    d = ImageDraw.Draw(img)
    d.line(chaikin_smooth([(112, 284), (144, 310), (198, 308), (218, 274)], 2, closed=False), fill=(248, 206, 84, 255), width=9)

    # 6. Heroic Chiseled Head, Sharp Jawline, Noble Beard, Fierce Determined Eyes & Gilded Circlet!
    neck = (232, 212, 294, 260)
    fill_linear_grad_mask(img, lambda md: md.ellipse(neck, fill=255), (218, 162, 126), (154, 98, 68), (234, 212), (294, 258), outline_box=neck, outline_kind="ellipse", outline_w=6)

    # Sharp heroic chiseled face silhouette (wider cheekbone, tapering cleanly into resolute square chin!)
    face_pts = chaikin_smooth([(182, 132), (194, 78), (264, 62), (336, 82), (350, 140), (338, 204), (298, 244), (254, 246), (206, 222)], 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(face_pts, fill=255),
        (246, 200, 164), (178, 118, 84), (198, 82), (344, 234),
        outline_pts=face_pts, outline_w=9, spec_pt=(242, 114, 52, 0.34),
    )

    # Sculpted Noble Brown Beard & Mustache contouring sharp square jaw
    beard = chaikin_smooth([(194, 174), (226, 200), (282, 200), (326, 184), (344, 168), (336, 212), (304, 244), (256, 248), (208, 228)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(beard, fill=255), (124, 76, 42), (60, 34, 18), (206, 176), (336, 246), outline_pts=beard, outline_w=7)
    d = ImageDraw.Draw(img)
    # Resolute firm mouth line + strong nose bridge
    d.line([(264, 206), (304, 204)], fill=(214, 154, 126, 255), width=6)
    d.line([(290, 144), (305, 174), (289, 180)], fill=(156, 98, 68, 255), width=6)

    # Narrow Determined Warrior Eyes under fierce inward-angled noble brows (NOT wide cartoon circles!)
    for ex, tilt in [(254, 1), (312, -1)]:
        eye_p = [(ex - 16, 150 - 2 * tilt), (ex + 2, 144), (ex + 16, 152 + 2 * tilt), (ex + 2, 160)]
        d.polygon(eye_p, fill=(248, 244, 238, 255), outline=INK)
        d.ellipse((ex - 2, 146, ex + 10, 158), fill=(52, 34, 22, 255))
        d.ellipse((ex + 2, 147, ex + 7, 152), fill=(255, 255, 255, 255))
        d.line([(ex - 17, 148 - 2 * tilt), (ex + 17, 149 + 2 * tilt)], fill=INK, width=5)
    # Bold inward-angled determined eyebrows
    d.line([(230, 128), (274, 140)], fill=(68, 38, 20, 255), width=12)
    d.line([(294, 140), (336, 126)], fill=(68, 38, 20, 255), width=12)

    # Layered Windswept Brown Hair + Royal Gilded Paladin Headband/Circlet!
    hair = chaikin_smooth([
        (164, 162), (154, 102), (182, 46), (244, 24), (312, 32), (358, 64),
        (368, 102), (344, 120), (316, 98), (272, 98), (220, 114), (200, 154), (194, 186),
    ], 2)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(hair, fill=255),
        (168, 108, 58), (68, 38, 20), (206, 32), (352, 150),
        outline_pts=hair, outline_w=8, spec_pt=(244, 58, 60, 0.48),
    )
    # Royal gilded paladin circlet/browband with sapphire centerpiece!
    band = chaikin_smooth([(192, 112), (242, 94), (294, 92), (344, 106), (340, 120), (292, 108), (242, 110), (196, 126)], 2)
    fill_linear_grad_mask(img, lambda md: md.polygon(band, fill=255), (255, 224, 96), (168, 108, 22), (196, 94), (342, 122), outline_pts=band, outline_w=5)
    d = ImageDraw.Draw(img)
    d.polygon([(284, 82), (296, 100), (284, 116), (272, 100)], fill=(72, 182, 255, 255), outline=INK)
    # Ear peeking on left
    ear = (182, 146, 210, 180)
    fill_linear_grad_mask(img, lambda md: md.ellipse(ear, fill=255), (234, 184, 148), (180, 124, 90), (184, 148), (210, 178), outline_box=ear, outline_kind="ellipse", outline_w=6)

    return finalize_painterly_part(img, (128, 128), outline_px=5, seed=111)


def paint_roland_cape() -> Image.Image:
    """128x128: Flowing royal-blue cape with golden embroidered hem, shoulder clasp at (86, 30)."""
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    # Anchor shoulder clasp around (344, 120) -> (86, 30) in 128x128
    cape_main = [
        (352, 104), (382, 140), (318, 396), (236, 442),
        (134, 466), (48, 434), (96, 304), (196, 184), (294, 114),
    ]
    fill_linear_grad_mask(
        img, lambda md: md.polygon(cape_main, fill=255),
        (72, 134, 246), (22, 52, 142), (320, 120), (88, 456),
        outline_pts=cape_main, outline_w=9, spec_pt=(268, 198, 92, 0.34),
    )
    # Shaded cloth fold shadows
    fold1 = [(316, 148), (242, 316), (170, 442), (218, 436), (284, 314), (344, 156)]
    fill_linear_grad_mask(img, lambda md: md.polygon(fold1, fill=255), (24, 54, 144), (16, 36, 102), (316, 148), (180, 440), outline_w=0)
    fold2 = [(270, 156), (166, 294), (82, 428), (118, 440), (206, 306), (296, 162)]
    fill_linear_grad_mask(img, lambda md: md.polygon(fold2, fill=255), (96, 160, 255), (42, 94, 206), (280, 160), (96, 430), outline_w=0)

    # Golden embroidered bottom border trim
    d = ImageDraw.Draw(img)
    hem = [(64, 424), (140, 450), (232, 428), (308, 386)]
    d.line(hem, fill=(246, 204, 82, 255), width=16, joint="curve")
    d.line(hem, fill=(166, 112, 26, 255), width=4, joint="curve")
    # Golden shoulder clasp brooch
    brooch = (324, 100, 366, 142)
    fill_linear_grad_mask(img, lambda md: md.ellipse(brooch, fill=255), (255, 224, 106), (176, 118, 28), (328, 104), (364, 140), outline_box=brooch, outline_kind="ellipse", outline_w=6)

    return finalize_painterly_part(img, (128, 128), outline_px=5, seed=102)


def paint_roland_leg() -> Image.Image:
    """48x64 (drawn at 192x256): Armored silver-gold greave & sabaton boot, hip pivot at (24, 10)."""
    W, H = 192, 256
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # Thigh & greave
    leg = [(56, 22), (132, 22), (136, 184), (58, 184)]
    fill_linear_grad_mask(img, lambda md: md.polygon(leg, fill=255), (218, 228, 240), (92, 102, 124), (58, 28), (134, 180), outline_pts=leg, outline_w=8, spec_pt=(84, 96, 36, 0.45))
    # Golden knee poleyn
    knee = (54, 78, 140, 134)
    fill_linear_grad_mask(img, lambda md: md.ellipse(knee, fill=255), (252, 214, 92), (156, 102, 24), (60, 82), (136, 130), outline_box=knee, outline_kind="ellipse", outline_w=7, spec_pt=(84, 96, 22, 0.55))
    # Armored sabaton boot facing RIGHT
    boot = [(52, 174), (138, 174), (174, 212), (170, 238), (48, 238)]
    fill_linear_grad_mask(img, lambda md: md.polygon(boot, fill=255), (206, 216, 230), (74, 84, 106), (56, 176), (170, 236), outline_pts=boot, outline_w=8, spec_pt=(112, 198, 34, 0.45))
    d = ImageDraw.Draw(img)
    d.line([(56, 180), (140, 180)], fill=(244, 202, 82, 255), width=8)
    return finalize_painterly_part(img, (48, 64), outline_px=4, seed=103)


def paint_roland_shield() -> Image.Image:
    """80x96 (drawn at 320x384): Ornate royal-blue & golden lion kite shield."""
    W, H = 320, 384
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    outer = [(44, 40), (160, 24), (276, 40), (266, 224), (160, 358), (54, 224)]
    fill_linear_grad_mask(
        img, lambda md: md.polygon(outer, fill=255),
        (255, 222, 102), (154, 102, 24), (56, 36), (268, 348),
        outline_pts=outer, outline_w=10, spec_pt=(116, 98, 72, 0.55),
    )
    inner = [(70, 66), (160, 52), (250, 66), (240, 214), (160, 322), (80, 214)]
    fill_linear_grad_mask(
        img, lambda md: md.polygon(inner, fill=255),
        (68, 134, 244), (20, 50, 134), (76, 62), (246, 316),
        outline_pts=inner, outline_w=7, spec_pt=(122, 122, 68, 0.42),
    )
    # Embossed golden lion crest centerpiece
    crest = (114, 126, 206, 222)
    fill_linear_grad_mask(img, lambda md: md.ellipse(crest, fill=255), (255, 228, 112), (172, 114, 24), (118, 130), (204, 220), outline_box=crest, outline_kind="ellipse", outline_w=6, spec_pt=(144, 152, 28, 0.55))
    d = ImageDraw.Draw(img)
    # Subtle heraldic cross behind medallion + metallic specular streak
    d.line([(160, 62), (160, 310)], fill=(250, 214, 96, 175), width=8)
    d.line([(86, 174), (234, 174)], fill=(250, 214, 96, 175), width=8)
    d.ellipse((132, 144, 188, 204), fill=(248, 204, 76, 255), outline=(124, 78, 18, 255), width=4)
    return finalize_painterly_part(img, (80, 96), outline_px=5, seed=104)


def paint_roland_sword() -> Image.Image:
    """
    128x128 (drawn at 512x512): Runed paladin greatsword with grip centered at (40, 88) -> (160, 352)
    pointing cleanly up-right (-45 deg) to tip at (114, 14) -> (456, 56).
    """
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    # Axis unit vector u = (cos(-45), sin(-45)) = (+0.707, -0.707); perp v = (+0.707, +0.707)
    gx, gy = 160.0, 352.0
    ux, uy = 0.7071, -0.7071
    vx, vy = 0.7071, 0.7071

    def pt(along: float, across: float) -> Tuple[float, float]:
        return (gx + ux * along + vx * across, gy + uy * along + vy * across)

    # Pommel orb at along=-64
    px, py = pt(-64, 0)
    pbox = (px - 26, py - 26, px + 26, py + 26)
    fill_linear_grad_mask(img, lambda md: md.ellipse(pbox, fill=255), (255, 224, 102), (156, 102, 22), (px - 22, py - 22), (px + 22, py + 22), outline_box=pbox, outline_kind="ellipse", outline_w=7)
    d = ImageDraw.Draw(img)
    d.ellipse((px - 11, py - 11, px + 11, py + 11), fill=(72, 168, 255, 255), outline=INK, width=4)

    # Leather-wrapped grip from -44 to +38
    grip = [pt(-46, -15), pt(38, -15), pt(38, 15), pt(-46, 15)]
    fill_linear_grad_mask(img, lambda md: md.polygon(grip, fill=255), (142, 86, 48), (68, 38, 22), pt(0, -16), pt(0, 16), outline_pts=grip, outline_w=7)
    d = ImageDraw.Draw(img)
    for step in (-28, -8, 12):
        d.line([pt(step, -14), pt(step + 8, 14)], fill=(54, 30, 18, 220), width=5)

    # Gleaming wide fullered greatsword blade from +54 to +418!
    blade_top = [pt(50, -34), pt(342, -26), pt(424, 0), pt(50, 0)]
    blade_bot = [pt(50, 0), pt(424, 0), pt(342, 26), pt(50, 34)]
    fill_linear_grad_mask(img, lambda md: md.polygon(blade_top, fill=255), (252, 254, 255), (176, 194, 218), pt(120, -34), pt(320, 4), outline_w=0)
    fill_linear_grad_mask(img, lambda md: md.polygon(blade_bot, fill=255), (164, 178, 202), (88, 100, 124), pt(120, 0), pt(320, 32), outline_w=0)
    blade_all = [pt(50, -34), pt(342, -26), pt(424, 0), pt(342, 26), pt(50, 34)]
    d = ImageDraw.Draw(img)
    d.line(blade_all + [blade_all[0]], fill=INK, width=8, joint="curve")
    # Glowing golden runed fuller channel down blade center!
    add_glow(img, *pt(210, 0), radius=48, rgb=(255, 214, 92), strength=0.38)
    d = ImageDraw.Draw(img)
    d.line([pt(68, 0), pt(318, 0)], fill=(255, 226, 108, 255), width=11)
    d.line([pt(82, 0), pt(300, 0)], fill=(255, 250, 212, 255), width=4)

    # Sculpted Golden Winged Crossguard at along=+46
    guard = [
        pt(64, -78), pt(74, -52), pt(64, 0), pt(74, 52), pt(64, 78),
        pt(32, 62), pt(28, 0), pt(32, -62),
    ]
    fill_linear_grad_mask(img, lambda md: md.polygon(guard, fill=255), (255, 226, 104), (164, 106, 24), pt(66, -72), pt(30, 72), outline_pts=guard, outline_w=8, spec_pt=(*pt(52, -16), 34, 0.55))
    cx, cy = pt(48, 0)
    d = ImageDraw.Draw(img)
    d.ellipse((cx - 14, cy - 14, cx + 14, cy + 14), fill=(76, 186, 255, 255), outline=INK, width=4)

    return finalize_painterly_part(img, (128, 128), outline_px=4, seed=105)


def paint_roland_memorial() -> Image.Image:
    """96x112 (drawn at 384x448): Radiant golden paladin greatsword planted vertically in cracked stone."""
    W, H = 384, 448
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    add_glow(img, 192, 228, 146, (255, 206, 86), 0.62)

    # Cracked stone mound base
    stone = [(64, 376), (112, 314), (272, 314), (324, 378), (274, 412), (112, 412)]
    fill_linear_grad_mask(img, lambda md: md.polygon(stone, fill=255), (162, 160, 156), (76, 74, 82), (112, 316), (296, 408), outline_pts=stone, outline_w=8)
    d = ImageDraw.Draw(img)
    d.line([(132, 344), (186, 368), (156, 398)], fill=(48, 42, 44, 210), width=5)
    d.line([(256, 340), (206, 366), (242, 396)], fill=(48, 42, 44, 210), width=5)

    # Vertical greatsword blade plunged into stone
    bl_l = [(164, 166), (192, 166), (192, 354), (168, 346)]
    bl_r = [(192, 166), (220, 166), (216, 346), (192, 354)]
    fill_linear_grad_mask(img, lambda md: md.polygon(bl_l, fill=255), (250, 252, 255), (184, 198, 220), (164, 166), (192, 354), outline_w=0)
    fill_linear_grad_mask(img, lambda md: md.polygon(bl_r, fill=255), (164, 178, 202), (96, 108, 132), (192, 166), (220, 354), outline_w=0)
    d = ImageDraw.Draw(img)
    d.line([(164, 166), (168, 346), (192, 356), (216, 346), (220, 166)], fill=INK, width=7)
    d.line([(192, 176), (192, 336)], fill=(255, 224, 106, 255), width=9)

    # Golden crossguard & hilt rising up
    guard = [(108, 146), (192, 126), (276, 146), (262, 176), (192, 186), (122, 176)]
    fill_linear_grad_mask(img, lambda md: md.polygon(guard, fill=255), (255, 226, 106), (164, 108, 24), (118, 132), (266, 180), outline_pts=guard, outline_w=8)
    grip = [(178, 70), (206, 70), (206, 142), (178, 142)]
    fill_linear_grad_mask(img, lambda md: md.polygon(grip, fill=255), (138, 84, 48), (68, 38, 22), (178, 70), (206, 142), outline_pts=grip, outline_w=7)
    pbox = (168, 32, 216, 80)
    fill_linear_grad_mask(img, lambda md: md.ellipse(pbox, fill=255), (255, 226, 106), (168, 112, 26), (172, 36), (212, 76), outline_box=pbox, outline_kind="ellipse", outline_w=7)

    # Floating golden holy motes
    d = ImageDraw.Draw(img)
    for mx, my, mr in [(112, 232, 8), (274, 212, 7), (136, 106, 6), (256, 102, 8), (192, 260, 6)]:
        d.ellipse((mx - mr, my - mr, mx + mr, my + mr), fill=(255, 244, 172, 230))

    return finalize_painterly_part(img, (96, 112), outline_px=4, seed=106)


# =============================================================================
# 2. LYRA — THE ELVEN STARLIGHT ARCANE ARCHER (6 parts)
# =============================================================================

def paint_lyra_body() -> Image.Image:
    """128x128 (drawn at 512x512): Sleek mystical elven ranger w/ draped flowing hood, continuous woven golden braid, tiered bronze-leaf pauldron & fierce glowing cyan eyes."""
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))

    # 1. Leather arrow quiver peeking behind left shoulder with glowing cyan-fletched arrows
    quiv = [(118, 206), (170, 188), (202, 342), (154, 354)]
    fill_linear_grad_mask(img, lambda md: md.polygon(quiv, fill=255), (144, 92, 50), (68, 40, 22), (122, 192), (198, 348), outline_pts=quiv, outline_w=7)
    d = ImageDraw.Draw(img)
    for ax, ay in [(116, 152), (138, 144), (158, 156)]:
        d.line([(ax, ay), (ax + 18, ay + 52)], fill=(198, 154, 92, 255), width=7)
        d.polygon([(ax - 12, ay + 4), (ax + 4, ay - 12), (ax + 14, ay + 16)], fill=(108, 244, 255, 255), outline=INK)

    # 2. Fitted Sleek Emerald-Leather Ranger Corset & Tunic (athletic tapered waist!)
    torso = chaikin_smooth([(186, 260), (262, 252), (334, 262), (316, 384), (332, 444), (260, 474), (186, 444), (202, 384)], 2)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(torso, fill=255),
        (76, 172, 98), (20, 68, 38), (198, 262), (324, 464),
        outline_pts=torso, outline_w=8, spec_pt=(244, 304, 58, 0.38),
    )
    # Fitted brown leather bodice corset & diagonal quiver cross-strap
    corset = chaikin_smooth([(198, 314), (260, 332), (322, 314), (316, 396), (260, 412), (202, 396)], 2)
    fill_linear_grad_mask(img, lambda md: md.polygon(corset, fill=255), (136, 86, 46), (62, 36, 20), (202, 316), (318, 406), outline_pts=corset, outline_w=6)
    strap = [(194, 268), (220, 260), (324, 386), (300, 402)]
    fill_linear_grad_mask(img, lambda md: md.polygon(strap, fill=255), (166, 110, 60), (78, 46, 24), (196, 266), (320, 398), outline_pts=strap, outline_w=6)
    # Ornate Silver Elven Leaf Belt Clasp
    belt = [(194, 386), (326, 386), (322, 416), (198, 416)]
    fill_linear_grad_mask(img, lambda md: md.polygon(belt, fill=255), (124, 76, 42), (58, 32, 18), (196, 386), (324, 416), outline_pts=belt, outline_w=6)
    clasp = [(262, 376), (288, 401), (262, 426), (236, 401)]
    fill_linear_grad_mask(img, lambda md: md.polygon(clasp, fill=255), (240, 250, 255), (118, 140, 158), (242, 380), (284, 422), outline_pts=clasp, outline_w=6)

    # 3. Sculpted Tiered Bronze-Leaf Pauldron (curved elven leaf plates on shoulder!)
    p_lo = chaikin_smooth([(136, 310), (164, 276), (230, 294), (214, 344), (154, 344)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(p_lo, fill=255), (198, 134, 72), (84, 46, 22), (144, 282), (222, 342), outline_pts=p_lo, outline_w=7)
    p_hi = chaikin_smooth([(132, 274), (168, 236), (228, 248), (238, 294), (188, 312), (142, 302)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(p_hi, fill=255), (236, 174, 102), (108, 62, 28), (142, 240), (232, 308), outline_pts=p_hi, outline_w=8, spec_pt=(176, 260, 34, 0.58))
    d = ImageDraw.Draw(img)
    d.line(chaikin_smooth([(146, 294), (190, 304), (230, 286)], 2, closed=False), fill=(250, 218, 138, 255), width=6)

    # 4. Smoothly Curved, Draped Flowing Emerald Elven Hood (silky organic cowl!)
    hood_outer = chaikin_smooth([
        (164, 264), (138, 206), (134, 128), (166, 62), (230, 24), (286, 24),
        (344, 62), (370, 132), (356, 214), (310, 266), (242, 278), (194, 274),
    ], 4)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(hood_outer, fill=255),
        (78, 182, 106), (18, 66, 36), (194, 34), (356, 252),
        outline_pts=hood_outer, outline_w=9, spec_pt=(236, 66, 70, 0.38),
    )
    # Soft interior hood shadow framing pale elven face!
    hood_cav = chaikin_smooth([(192, 224), (182, 146), (212, 78), (274, 64), (334, 92), (348, 166), (324, 234), (254, 248)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(hood_cav, fill=255), (14, 42, 26), (26, 68, 42), (212, 76), (332, 232), outline_w=0)

    # Delicate curved silver elven leaf embroidery tracing hood rim!
    rim_curve = chaikin_smooth([(224, 52), (288, 54), (342, 92), (360, 158), (344, 226), (298, 262)], 3, closed=False)
    d = ImageDraw.Draw(img)
    d.line(rim_curve, fill=(230, 246, 250, 245), width=9, joint="curve")

    # 5. Sleek Fair Elven Face + Pointed Ear + Fierce Narrow Glowing Cyan Eyes
    face = chaikin_smooth([(204, 138), (222, 90), (282, 82), (336, 108), (344, 166), (318, 224), (274, 236), (224, 214)], 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(face, fill=255),
        (252, 218, 194), (198, 144, 120), (224, 96), (336, 228),
        outline_pts=face, outline_w=6, spec_pt=(264, 132, 42, 0.34),
    )
    # Soft top-hood cast shadow across forehead
    d = ImageDraw.Draw(img)
    ear_r = chaikin_smooth([(338, 142), (402, 106), (366, 152), (342, 174)], 2)
    fill_linear_grad_mask(img, lambda md: md.polygon(ear_r, fill=255), (250, 212, 184), (192, 138, 114), (338, 142), (398, 112), outline_pts=ear_r, outline_w=6)

    # Golden Blonde Swooping Bangs framing forehead
    bangs = chaikin_smooth([(202, 146), (214, 92), (274, 78), (332, 100), (340, 128), (298, 110), (244, 124), (214, 174)], 3)
    fill_linear_grad_mask(img, lambda md: md.polygon(bangs, fill=255), (255, 228, 128), (182, 128, 42), (220, 82), (334, 142), outline_pts=bangs, outline_w=6)

    # Fierce Narrow Glowing Electric-Cyan Elven Eyes (matching portrait!)
    for ex, tilt in [(258, 1), (312, -1)]:
        add_glow(img, ex, 158, 24, (68, 236, 255), 0.80)
        d = ImageDraw.Draw(img)
        eye_p = [(ex - 16, 158 - 3 * tilt), (ex + 1, 150), (ex + 16, 157 + 3 * tilt), (ex + 1, 165)]
        d.polygon(eye_p, fill=(116, 248, 255, 255), outline=INK)
        d.line([(ex - 19, 154 - 3 * tilt), (ex + 1, 148), (ex + 19, 154 + 3 * tilt)], fill=INK, width=6)
        d.ellipse((ex - 4, 153, ex + 5, 161), fill=(248, 255, 255, 255))
    d = ImageDraw.Draw(img)
    d.line([(240, 139), (276, 146)], fill=(146, 98, 38, 255), width=6)
    d.line([(294, 146), (328, 137)], fill=(146, 98, 38, 255), width=6)
    d.line([(272, 200), (298, 198)], fill=(196, 108, 102, 255), width=5)

    # 6. Smooth Continuous Woven Golden Hair Braid tapering organically over her shoulder!
    braid_spine = [(218, 174), (226, 214), (242, 256), (260, 298), (272, 342), (276, 376)]
    braid_w = [18.0, 20.0, 19.0, 16.5, 13.0, 4.0]
    left_edge, right_edge = [], []
    for i, ((bx, by), bw) in enumerate(zip(braid_spine, braid_w)):
        left_edge.append((bx - bw, by + 3))
        right_edge.append((bx + bw, by - 3))
    braid_poly = chaikin_smooth(left_edge + list(reversed(right_edge)), 3)
    fill_linear_grad_mask(
        img, lambda md: md.polygon(braid_poly, fill=255),
        (255, 230, 128), (174, 118, 36), (214, 174), (282, 372),
        outline_pts=braid_poly, outline_w=6, spec_pt=(236, 232, 32, 0.40),
    )
    # Subtle herringbone woven plait lines + tiny emerald hair tie near tip
    d = ImageDraw.Draw(img)
    for i in range(1, len(braid_spine) - 1):
        bx, by = braid_spine[i]
        bw = braid_w[i] * 0.85
        d.line([(bx - bw, by - 7), (bx + 2, by + 6), (bx + bw, by - 7)], fill=(154, 102, 28, 210), width=4)
    d.line([(260, 344), (286, 340)], fill=(54, 186, 102, 255), width=9)

    return finalize_painterly_part(img, (128, 128), outline_px=5, seed=211)


def paint_lyra_cape() -> Image.Image:
    """128x128: Flowing forest-emerald & silver-trimmed elven cloak, clasp at (86, 28)."""
    W = 512
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    cloak = [
        (352, 98), (378, 136), (314, 378), (222, 412),
        (170, 456), (98, 420), (42, 438), (94, 294), (192, 174), (296, 110),
    ]
    fill_linear_grad_mask(
        img, lambda md: md.polygon(cloak, fill=255),
        (68, 168, 96), (20, 68, 40), (326, 112), (76, 444),
        outline_pts=cloak, outline_w=8, spec_pt=(256, 196, 86, 0.30),
    )
    # Shadowed fold + silver filigree border
    fold = [(306, 148), (218, 302), (126, 418), (168, 432), (254, 310), (336, 158)]
    fill_linear_grad_mask(img, lambda md: md.polygon(fold, fill=255), (22, 72, 42), (14, 46, 28), (306, 148), (144, 424), outline_w=0)
    d = ImageDraw.Draw(img)
    d.line([(56, 426), (104, 410), (168, 442), (222, 398), (302, 368)], fill=(224, 240, 244, 235), width=10, joint="curve")
    # Silver leaf clasp
    clasp = (324, 96, 362, 134)
    fill_linear_grad_mask(img, lambda md: md.ellipse(clasp, fill=255), (236, 248, 252), (128, 152, 166), (326, 98), (360, 132), outline_box=clasp, outline_kind="ellipse", outline_w=5)
    return finalize_painterly_part(img, (128, 128), outline_px=5, seed=202)


def paint_lyra_leg() -> Image.Image:
    """48x64 (drawn at 192x256): Sleek emerald legging & cuffed leather elven boot, hip pivot at (24, 10)."""
    W, H = 192, 256
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    thigh = [(64, 20), (126, 20), (124, 118), (66, 118)]
    fill_linear_grad_mask(img, lambda md: md.polygon(thigh, fill=255), (56, 136, 78), (24, 62, 36), (64, 20), (126, 118), outline_pts=thigh, outline_w=7)
    # Supple cuffed leather ranger boot facing RIGHT
    boot = [(60, 106), (132, 106), (134, 184), (170, 216), (166, 238), (54, 238)]
    fill_linear_grad_mask(img, lambda md: md.polygon(boot, fill=255), (162, 106, 62), (76, 44, 24), (62, 112), (166, 236), outline_pts=boot, outline_w=8, spec_pt=(96, 152, 34, 0.36))
    # Silver elven boot cuff trim
    cuff = [(56, 102), (136, 102), (134, 124), (58, 124)]
    fill_linear_grad_mask(img, lambda md: md.polygon(cuff, fill=255), (228, 240, 246), (118, 138, 152), (58, 102), (134, 124), outline_pts=cuff, outline_w=6)
    return finalize_painterly_part(img, (48, 64), outline_px=4, seed=203)


def paint_lyra_bow() -> Image.Image:
    """96x128 (drawn at 384x512): Ornate curved golden-oak & cyan arcane recurve bow facing RIGHT, grip centered at (48, 64)."""
    W, H = 384, 512
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # Glowing starlight bowstring along back
    add_glow(img, 124, 256, 68, (88, 236, 255), 0.36)
    d = ImageDraw.Draw(img)
    d.line([(120, 44), (116, 256), (120, 468)], fill=(176, 248, 255, 225), width=6)

    # Ornate recurve bow limbs curving gracefully RIGHT around grip (192, 256)
    bow_pts = [
        (114, 38), (168, 68), (224, 132), (242, 198),
        (220, 256),
        (242, 314), (224, 380), (168, 444), (114, 474),
    ]
    # Thick outer ink + rich golden-oak stave + glowing cyan rune vein
    d.line(bow_pts, fill=INK, width=42, joint="curve")
    d.line(bow_pts, fill=(144, 90, 44, 255), width=28, joint="curve")
    d.line(bow_pts, fill=(214, 154, 78, 255), width=16, joint="curve")

    # Glowing cyan arcane crystal inlays at upper/lower bow bends + tips!
    for cx, cy, r in [(116, 42, 20), (226, 136, 16), (226, 376, 16), (116, 470, 20)]:
        add_glow(img, cx, cy, r * 2.2, (76, 236, 255), 0.78)
        d = ImageDraw.Draw(img)
        d.ellipse((cx - r * 0.65, cy - r * 0.65, cx + r * 0.65, cy + r * 0.65), fill=(154, 250, 255, 255), outline=INK, width=4)

    # Illuminated cyan vein running along bow stave
    d = ImageDraw.Draw(img)
    d.line(bow_pts[1:-1], fill=(122, 244, 255, 240), width=6, joint="curve")

    # Ornate golden-wrapped center grip right at (220, 256) -> centered near x=192..220
    grip_box = (196, 220, 244, 292)
    fill_linear_grad_mask(img, lambda md: md.rounded_rectangle(grip_box, radius=14, fill=255), (252, 218, 102), (156, 102, 26), (196, 220), (244, 292), outline_box=grip_box, outline_kind="rounded", outline_w=6)

    return finalize_painterly_part(img, (96, 128), outline_px=3, rim_strength=0.18, seed=204)


def paint_lyra_arrow_charge() -> Image.Image:
    """96x48 (drawn at 384x192): Blazing cyan-white starlight energy arrow pointing strictly RIGHT."""
    W, H = 384, 192
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    add_glow(img, 296, 96, 76, (72, 232, 255), 0.92)
    add_glow(img, 148, 96, 56, (96, 238, 255), 0.65)
    d = ImageDraw.Draw(img)
    # Glowing fletched energy wings at tail
    wing_t = [(28, 54), (118, 86), (92, 96), (28, 76)]
    wing_b = [(28, 138), (118, 106), (92, 96), (28, 116)]
    d.polygon(wing_t, fill=(116, 244, 255, 245), outline=(42, 164, 214, 255))
    d.polygon(wing_b, fill=(116, 244, 255, 245), outline=(42, 164, 214, 255))
    # Blazing starlight shaft
    d.line([(48, 96), (316, 96)], fill=(92, 238, 255, 255), width=18)
    d.line([(56, 96), (330, 96)], fill=(252, 255, 255, 255), width=8)
    # Radiant starlight diamond arrowhead
    head = [(274, 58), (366, 96), (274, 134), (296, 96)]
    d.polygon(head, fill=(154, 250, 255, 255), outline=(36, 142, 206, 255))
    d.polygon([(296, 76), (354, 96), (296, 116), (308, 96)], fill=(255, 255, 255, 255))
    return img.resize((96, 48), Image.Resampling.LANCZOS)


def paint_lyra_memorial() -> Image.Image:
    """96x112 (drawn at 384x448): Translucent glowing cyan-emerald arcane bow & starlight sigil hovering above ground."""
    W, H = 384, 448
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    add_glow(img, 192, 224, 152, (76, 234, 255), 0.68)
    # Isometric ground starlight sigil pedestal
    d = ImageDraw.Draw(img)
    d.ellipse((64, 342, 320, 414), fill=(46, 186, 224, 85), outline=(146, 248, 255, 225), width=6)
    d.ellipse((104, 356, 280, 400), outline=(224, 254, 255, 200), width=4)

    # Hovering glowing translucent arcane bow oriented upright-diagonal
    bow = paint_lyra_bow().resize((248, 330), Image.Resampling.LANCZOS).rotate(22, resample=Image.Resampling.BICUBIC, expand=True)
    # Spectral cyan ethereal tint
    arr = np.array(bow, dtype=np.float32)
    arr[:, :, 0] = np.clip(arr[:, :, 0] * 0.45 + 110.0, 0, 255)
    arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.72 + 110.0, 0, 255)
    arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.85 + 135.0, 0, 255)
    arr[:, :, 3] = np.clip(arr[:, :, 3] * 0.90, 0, 255)
    bow_ghost = Image.fromarray(arr.astype(np.uint8), "RGBA")
    img.alpha_composite(bow_ghost, ((W - bow_ghost.width) // 2, 24))

    # Drifting starlight sparkles
    d = ImageDraw.Draw(img)
    for sx, sy, sr in [(104, 144, 10), (288, 128, 9), (272, 294, 8), (112, 288, 7), (192, 76, 11)]:
        d.line([(sx - sr, sy), (sx + sr, sy)], fill=(238, 254, 255, 240), width=4)
        d.line([(sx, sy - sr), (sx, sy + sr)], fill=(238, 254, 255, 240), width=4)
    return img.resize((96, 112), Image.Resampling.LANCZOS)


# =============================================================================
# 3. HEROIC SWEEPING CRESCENT CLEAVE SMEAR (192x192 Tintable ADD-Ready RGBA)
# =============================================================================

def paint_hero_cleave() -> Image.Image:
    """
    192x192 (drawn at 768x768): Dramatic sweeping hand-painted crescent sword-cleave smear
    (bright white-ivory core fading into luminous tapered motion streaks — neutral so Phaser tints
    gold for Roland, cyan for Lyra, crimson for Boss!).
    """
    W = 768
    cx = cy = W / 2.0
    yy, xx = np.mgrid[0:W, 0:W].astype(np.float32)
    dx, dy = xx - cx, yy - cy
    r = np.hypot(dx, dy)
    ang = np.arctan2(dy, dx)  # -pi..pi (0 = RIGHT)

    # Sweeping ~215-degree crescent centered around RIGHT-FORWARD (-115 deg .. +100 deg)
    # Progress p from 0 (trailing tail at -115 deg) to 1 (razor-bright leading blade edge at +95 deg)
    a_start = math.radians(-118.0)
    a_end = math.radians(96.0)
    p = (ang - a_start) / (a_end - a_start)
    in_arc = (p >= 0.0) & (p <= 1.0)
    p_c = np.clip(p, 0.0, 1.0)

    # Outer edge sweeps smoothly along radius 334, inner edge widens dramatically toward leading blade tip!
    outer_r = 338.0 - 24.0 * (1.0 - p_c) ** 2
    width = 16.0 + 132.0 * (np.maximum(0.0, np.sin(p_c * math.pi)) ** 0.72) * (0.35 + 0.65 * p_c)
    inner_r = outer_r - width

    # Radial profile: razor-sharp bright outer blade rim, wispy tapered inner wake
    radial_t = np.clip((r - inner_r) / np.maximum(1.0, outer_r - inner_r), 0.0, 1.0)
    outer_fade = np.clip((outer_r + 12.0 - r) / 14.0, 0.0, 1.0)
    inner_fade = np.clip((r - inner_r) / np.maximum(16.0, width * 0.55), 0.0, 1.0) ** 1.4
    lead_fade = np.clip((1.0 - p_c) / 0.07, 0.0, 1.0)
    tail_fade = np.clip(p_c / 0.35, 0.0, 1.0) ** 1.3

    # Painterly speed-streak modulation along radius
    streak_mod = 0.74 + 0.26 * np.sin(r * 0.14 + p_c * 6.0) * np.sin(r * 0.06)
    alpha = np.where(in_arc, outer_fade * inner_fade * lead_fade * tail_fade * streak_mod, 0.0)

    # Razor-bright pure-white blade core right along outer edge
    core_mask = np.where(in_arc, np.clip(1.0 - np.abs(r - (outer_r - 12.0)) / 18.0, 0.0, 1.0) * lead_fade * (p_c ** 0.8), 0.0)
    alpha = np.clip(np.maximum(alpha * 0.92, core_mask), 0.0, 1.0)

    # Soft outer bloom + neutral white-ivory-gold coloring for vivid Phaser tinting
    alpha_glow = cv2.GaussianBlur(alpha, (0, 0), sigmaX=10.0)
    final_a = np.clip(np.maximum(alpha, alpha_glow * 0.65), 0.0, 1.0)

    # Pure white leading core, warm ivory-cream mid wake
    r_ch = np.full((W, W), 255.0, dtype=np.float32)
    g_ch = 244.0 + 11.0 * core_mask
    b_ch = 222.0 + 33.0 * core_mask

    img = Image.fromarray(
        np.dstack([
            np.clip(r_ch, 0, 255).astype(np.uint8),
            np.clip(g_ch, 0, 255).astype(np.uint8),
            np.clip(b_ch, 0, 255).astype(np.uint8),
            np.clip(final_a * 255.0, 0, 255).astype(np.uint8),
        ]),
        mode="RGBA",
    )

    # Crisp energy sparks flying off leading edge
    d = ImageDraw.Draw(img)
    for deg, rad_off, sz in [(72, 344, 9), (46, 352, 8), (18, 348, 7), (-18, 336, 7), (86, 320, 11)]:
        a = math.radians(deg)
        sx, sy = cx + math.cos(a) * rad_off, cy + math.sin(a) * rad_off
        d.ellipse((sx - sz, sy - sz, sx + sz, sy + sz), fill=(255, 255, 255, 240))

    return img.resize((192, 192), Image.Resampling.LANCZOS)


# =============================================================================
# 4. Main Pipeline: Save All 13 Parts, Register Manifest & Generate Assembled QA Preview
# =============================================================================

def build_assembled_qa_sheet(scratch: Path):
    """Renders BOTH individual parts AND assembled Sir Roland / Lyra poses over grass + checkerboard."""
    scratch.mkdir(parents=True, exist_ok=True)

    def checker(w: int, h: int, cell: int = 16) -> Image.Image:
        yy, xx = np.mgrid[0:h, 0:w]
        bg = np.where((((xx // cell) + (yy // cell)) % 2)[:, :, None] == 0, [52, 60, 74], [34, 40, 52]).astype(np.uint8)
        return Image.fromarray(bg, "RGB").convert("RGBA")

    # Sheet 1: All 13 individual parts over dark checkerboard
    parts = [
        ("hero.roland_body", "roland_body.png"),
        ("hero.roland_cape", "roland_cape.png"),
        ("hero.roland_leg", "roland_leg.png"),
        ("hero.roland_shield", "roland_shield.png"),
        ("hero.roland_sword", "roland_sword.png"),
        ("hero.roland_memorial", "roland_memorial.png"),
        ("hero.lyra_body", "lyra_body.png"),
        ("hero.lyra_cape", "lyra_cape.png"),
        ("hero.lyra_leg", "lyra_leg.png"),
        ("hero.lyra_bow", "lyra_bow.png"),
        ("hero.lyra_arrow_charge", "lyra_arrow_charge.png"),
        ("hero.lyra_memorial", "lyra_memorial.png"),
        ("vfx.hero_cleave", "hero_cleave.png"),
    ]
    cols, cw, ch = 5, 196, 212
    rows = math.ceil(len(parts) / cols)
    sh1 = checker(cols * cw, rows * ch)
    d1 = ImageDraw.Draw(sh1)
    for i, (k, fn) in enumerate(parts):
        r, c = divmod(i, cols)
        im = Image.open(HEROES_DIR / fn).convert("RGBA")
        ox = c * cw + (cw - im.width) // 2
        oy = r * ch + (192 - im.height) // 2
        sh1.alpha_composite(im, (ox, oy))
        d1.text((c * cw + 6, r * ch + 194), k, fill=(246, 236, 198, 255))
    sh1.convert("RGB").save(scratch / "hero_overhaul_parts.png")

    # Sheet 2: Assembled Heroes (Idle + Combat + Memorial) on real Emerald Valley grass next to archer_3!
    bg_map = Image.open(ASSETS_DIR / "maps" / "map_01.png").convert("RGBA").crop((80, 120, 920, 460))
    comp = bg_map.copy()

    def load_h(fn: str) -> Image.Image:
        return Image.open(HEROES_DIR / fn).convert("RGBA")

    def paste_scaled(dst: Image.Image, sp: Image.Image, cx: float, cy: float, sc: float, rot: float = 0.0, ox_r: float = 0.5, oy_r: float = 0.5):
        nw, nh = max(1, int(round(sp.width * sc))), max(1, int(round(sp.height * sc)))
        s = sp.resize((nw, nh), Image.Resampling.LANCZOS)
        # Pivot-preserving rotation
        if abs(rot) > 0.01:
            pad = max(nw, nh)
            tmp = Image.new("RGBA", (pad * 2, pad * 2), (0, 0, 0, 0))
            tmp.alpha_composite(s, (pad - int(nw * ox_r), pad - int(nh * oy_r)))
            tmp = tmp.rotate(-rot, resample=Image.Resampling.BICUBIC)
            dst.alpha_composite(tmp, (int(round(cx - pad)), int(round(cy - pad))))
        else:
            dst.alpha_composite(s, (int(round(cx - nw * ox_r)), int(round(cy - nh * oy_r))))

    # Reference archer_3 tower on left (~105px tall in-game)
    t3 = Image.open(ASSETS_DIR / "towers" / "archer_3.png").convert("RGBA")
    paste_scaled(comp, t3, 96, 196, 108 / 192.0)

    # Assemble Sir Roland Idle (x=240, y=210, ~80px tall -> sc=0.52)
    sc = 0.52
    for rx, ry, cleave in [(230, 210, False), (380, 210, True)]:
        # Rune seal underglow
        seal = Image.open(ASSETS_DIR / "turrets" / "rune_seal.png").convert("RGBA").resize((76, 42), Image.Resampling.LANCZOS)
        comp.alpha_composite(seal, (rx - 38, ry + 18))
        paste_scaled(comp, load_h("roland_cape.png"), rx - 2, ry - 8, sc, rot=(-16 if cleave else 0), ox_r=86/128, oy_r=30/128)
        paste_scaled(comp, load_h("roland_leg.png"), rx - 8, ry + 16, sc, rot=(-22 if cleave else 6), ox_r=0.5, oy_r=0.16)
        paste_scaled(comp, load_h("roland_leg.png"), rx + 8, ry + 16, sc, rot=(20 if cleave else -6), ox_r=0.5, oy_r=0.16)
        paste_scaled(comp, load_h("roland_body.png"), rx, ry - 4, sc, rot=(8 if cleave else 0))
        paste_scaled(comp, load_h("roland_sword.png"), rx + (18 if cleave else 12), ry + (4 if cleave else 2), sc, rot=(95 if cleave else -8), ox_r=40/128, oy_r=88/128)
        paste_scaled(comp, load_h("roland_shield.png"), rx - (4 if cleave else 14), ry + 6, sc, rot=(-8 if cleave else 0))
        if cleave:
            cl = load_h("hero_cleave.png")
            paste_scaled(comp, cl, rx + 26, ry, 0.56, rot=10)

    # Assemble Lyra Idle + Bow Shoot (x=545, x=695)
    for lx, ly, shoot in [(545, 210, False), (695, 210, True)]:
        seal = Image.open(ASSETS_DIR / "turrets" / "rune_seal.png").convert("RGBA").resize((76, 42), Image.Resampling.LANCZOS)
        comp.alpha_composite(seal, (lx - 38, ly + 18))
        paste_scaled(comp, load_h("lyra_cape.png"), lx - 2, ly - 8, sc, rot=(-14 if shoot else 0), ox_r=86/128, oy_r=28/128)
        paste_scaled(comp, load_h("lyra_leg.png"), lx - 7, ly + 16, sc, rot=(-18 if shoot else 5), ox_r=0.5, oy_r=0.16)
        paste_scaled(comp, load_h("lyra_leg.png"), lx + 7, ly + 16, sc, rot=(16 if shoot else -5), ox_r=0.5, oy_r=0.16)
        paste_scaled(comp, load_h("lyra_body.png"), lx, ly - 4, sc, rot=(6 if shoot else 0))
        paste_scaled(comp, load_h("lyra_bow.png"), lx + 18, ly + 2, sc * 0.92, rot=(-8 if shoot else 4))
        if shoot:
            paste_scaled(comp, load_h("lyra_arrow_charge.png"), lx + 24, ly, sc * 0.85, rot=-8, ox_r=0.25, oy_r=0.5)

    # Labels
    dc = ImageDraw.Draw(comp)
    for tx, lbl in [(48, "archer_3 ref"), (190, "Roland Idle"), (332, "Roland Cleave"), (510, "Lyra Idle"), (655, "Lyra Bow Shot")]:
        dc.rectangle((tx - 4, 286, tx + 106, 306), fill=(18, 16, 24, 195))
        dc.text((tx, 290), lbl, fill=(255, 232, 160, 255))
    comp.convert("RGB").save(scratch / "hero_overhaul_assembled.png")


def main():
    HEROES_DIR.mkdir(parents=True, exist_ok=True)
    print("1/4 Painting Sir Roland articulated parts (6 RGBA PNGs)...")
    paint_roland_body().save(HEROES_DIR / "roland_body.png", format="PNG", optimize=True)
    paint_roland_cape().save(HEROES_DIR / "roland_cape.png", format="PNG", optimize=True)
    paint_roland_leg().save(HEROES_DIR / "roland_leg.png", format="PNG", optimize=True)
    paint_roland_shield().save(HEROES_DIR / "roland_shield.png", format="PNG", optimize=True)
    paint_roland_sword().save(HEROES_DIR / "roland_sword.png", format="PNG", optimize=True)
    paint_roland_memorial().save(HEROES_DIR / "roland_memorial.png", format="PNG", optimize=True)

    print("2/4 Painting Lyra articulated parts (6 RGBA PNGs)...")
    paint_lyra_body().save(HEROES_DIR / "lyra_body.png", format="PNG", optimize=True)
    paint_lyra_cape().save(HEROES_DIR / "lyra_cape.png", format="PNG", optimize=True)
    paint_lyra_leg().save(HEROES_DIR / "lyra_leg.png", format="PNG", optimize=True)
    paint_lyra_bow().save(HEROES_DIR / "lyra_bow.png", format="PNG", optimize=True)
    paint_lyra_arrow_charge().save(HEROES_DIR / "lyra_arrow_charge.png", format="PNG", optimize=True)
    paint_lyra_memorial().save(HEROES_DIR / "lyra_memorial.png", format="PNG", optimize=True)

    print("3/4 Painting sweeping heroic cleave smear (vfx.hero_cleave)...")
    paint_hero_cleave().save(HEROES_DIR / "hero_cleave.png", format="PNG", optimize=True)

    print("4/4 Updating manifest.json, ASSETS_CREDITS.md & building assembled QA previews...")
    m_path = ASSETS_DIR / "manifest.json"
    m = json.loads(m_path.read_text(encoding="utf-8"))
    sheets = m.pop("spritesheets")
    hero_keys = {
        "hero.roland_body": "/assets/heroes/roland_body.png",
        "hero.roland_cape": "/assets/heroes/roland_cape.png",
        "hero.roland_leg": "/assets/heroes/roland_leg.png",
        "hero.roland_shield": "/assets/heroes/roland_shield.png",
        "hero.roland_sword": "/assets/heroes/roland_sword.png",
        "hero.roland_memorial": "/assets/heroes/roland_memorial.png",
        "hero.lyra_body": "/assets/heroes/lyra_body.png",
        "hero.lyra_cape": "/assets/heroes/lyra_cape.png",
        "hero.lyra_leg": "/assets/heroes/lyra_leg.png",
        "hero.lyra_bow": "/assets/heroes/lyra_bow.png",
        "hero.lyra_arrow_charge": "/assets/heroes/lyra_arrow_charge.png",
        "hero.lyra_memorial": "/assets/heroes/lyra_memorial.png",
        "vfx.hero_cleave": "/assets/heroes/hero_cleave.png",
    }
    m.update(hero_keys)
    m["spritesheets"] = sheets
    m_path.write_text(json.dumps(m, indent=2) + "\n", encoding="utf-8")

    cred_path = ASSETS_DIR / "ASSETS_CREDITS.md"
    cred = cred_path.read_text(encoding="utf-8")
    if "build-hero-overhaul.py" not in cred:
        cred = cred.replace(
            "- **License**: Original project assets — **CC0 1.0 Universal (Public Domain)**",
            "- Articulated 4× supersampled painterly Hero parts (`apps/client/public/assets/heroes/*.png`: Sir Roland & Lyra bodies, capes, legs, weapons, memorials, and `vfx.hero_cleave` via `tools/build-hero-overhaul.py`)\n  - **License**: Original project assets — **CC0 1.0 Universal (Public Domain)**",
            1,
        )
        cred_path.write_text(cred, encoding="utf-8")

    scratch = Path(r"C:\Users\Nguyen thai tuan\.gemini\antigravity\brain\22d78420-dc12-4b09-a66b-cfd55985797c\scratch")
    if scratch.parent.exists():
        build_assembled_qa_sheet(scratch)

    total_mb = sum(p.stat().st_size for p in ASSETS_DIR.rglob("*") if p.is_file()) / (1024 * 1024)
    heroes_kb = sum(p.stat().st_size for p in HEROES_DIR.glob("*.png")) / 1024
    print(f"Hero Overhaul complete! 13 hero parts = {heroes_kb:.0f} KB, TOTAL assets = {total_mb:.2f} MB")


if __name__ == "__main__":
    main()
