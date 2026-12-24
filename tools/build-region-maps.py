#!/usr/bin/env python3
"""
Kingdom Bastion TD — 5-Region x 3-Stage Campaign Expansion Map Builder
Generates all 10 brand-new 1280x720 hand-painted smooth-spline biome maps
(`map_01_b`, `map_01_c`, `map_02_a`, `map_02_c`, `map_03_a`, `map_03_c`,
`map_04_a`, `map_04_c`, `map_05_a`, `map_05_b`) and registers them in
`apps/client/public/assets/manifest.json`.

Does NOT modify or degrade the 6 existing maps (`map_01..map_05`, `endless`).
Strict output scope: apps/client/public/assets/**
"""

from __future__ import annotations

import importlib.util
import json
import math
import random
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT_DIR = Path(__file__).resolve().parent.parent
PAINTED_DIR = ROOT_DIR / "assets-packs" / "painted-art"
MAPS_DATA_DIR = ROOT_DIR / "packages" / "shared" / "src" / "data" / "maps"
ASSETS_DIR = ROOT_DIR / "apps" / "client" / "public" / "assets"
OUT_MAPS_DIR = ASSETS_DIR / "maps"


def _load_mod(name: str, rel: str):
    spec = importlib.util.spec_from_file_location(name, ROOT_DIR / rel)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


pkga = _load_mod("pkga", "tools/build-package-a-assets.py")
sample_smooth_path = pkga.sample_smooth_path
point_to_polylines_dist = pkga.point_to_polylines_dist
mirror_tile = pkga.mirror_tile
fbm_noise = pkga.fbm_noise
draw_prop_with_shadow = pkga.draw_prop_with_shadow
draw_rotated_bridge = pkga.draw_rotated_bridge
split_grid = pkga.split_grid
extract_transparent_from_white = pkga.extract_transparent_from_white

NEW_MAP_IDS = [
    "map_01_b", "map_01_c",
    "map_02_a", "map_02_c",
    "map_03_a", "map_03_c",
    "map_04_a", "map_04_c",
    "map_05_a", "map_05_b",
]


def parse_map_ts(map_id: str) -> dict:
    ts_file = MAPS_DATA_DIR / f"{map_id}.ts"
    text = ts_file.read_text(encoding="utf-8")
    biome_m = re.search(r"biome\s*:\s*['\"](\w+)['\"]", text)
    biome = biome_m.group(1) if biome_m else "emerald_valley"

    paths: List[List[Tuple[float, float]]] = []
    for wp_m in re.finditer(r"waypoints\s*:\s*\[(.*?)\]", text, flags=re.S):
        pts = [(float(x), float(y)) for x, y in re.findall(r"\{\s*x\s*:\s*([\d.]+)\s*,\s*y\s*:\s*([\d.]+)\s*\}", wp_m.group(1))]
        if len(pts) >= 2:
            paths.append(pts)

    slots: List[Tuple[float, float]] = []
    bs_m = re.search(r"buildSlots\s*:\s*\[(.*?)\]", text, flags=re.S)
    if bs_m:
        slots = [(float(x), float(y)) for x, y in re.findall(r"x\s*:\s*([\d.]+)\s*,\s*y\s*:\s*([\d.]+)", bs_m.group(1))]

    landmark_pos: Optional[Tuple[float, float]] = None
    lm_m = re.search(r"landmark\s*:\s*\{(.*?)\}", text, flags=re.S)
    if lm_m:
        xy = re.search(r"x\s*:\s*([\d.]+).*?y\s*:\s*([\d.]+)", lm_m.group(1), flags=re.S)
        if xy:
            landmark_pos = (float(xy.group(1)), float(xy.group(2)))

    return {"biome": biome, "paths": paths, "slots": slots, "landmark": landmark_pos}


def draw_arched_stone_bridge(img: Image.Image, cx: float, cy: float, ang_rad: float, length: float = 110, width: float = 68):
    """Paints a sturdy stylized medieval stone-and-timber arched bridge aligned with road angle."""
    bw, bh = int(length + 36), int(width + 36)
    patch = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    d = ImageDraw.Draw(patch)
    x0, y0, x1, y1 = 18, 18, bw - 18, bh - 18
    # Drop shadow onto river below
    d.rectangle((x0 + 4, y0 + 8, x1 + 4, y1 + 10), fill=(12, 24, 32, 125))
    # Cobble-plank bridge deck
    n = max(7, int(length / 14))
    pw = length / n
    for i in range(n):
        px0 = x0 + i * pw
        tone = 0.90 + 0.12 * ((i % 3) - 1)
        d.rectangle((px0, y0 + 6, px0 + pw - 2, y1 - 6), fill=(int(164 * tone), int(134 * tone), int(96 * tone), 255), outline=(44, 34, 28, 255), width=2)
    # Stone parapet walls + end bollards
    for ry in (y0, y1 - 10):
        d.rectangle((x0 - 4, ry, x1 + 4, ry + 10), fill=(154, 150, 144, 255), outline=(40, 34, 32, 255), width=2)
        for bx in (x0, (x0 + x1) * 0.5, x1):
            d.rounded_rectangle((bx - 7, ry - 3, bx + 7, ry + 13), radius=3, fill=(184, 178, 168, 255), outline=(36, 30, 28, 255), width=2)
    rot = patch.rotate(-math.degrees(ang_rad), resample=Image.Resampling.BICUBIC, expand=True)
    img.alpha_composite(rot, (int(round(cx - rot.width / 2.0)), int(round(cy - rot.height / 2.0))))


def add_torch_brazier(img: Image.Image, tx: float, ty: float, glow_rgb: Tuple[int, int, int] = (255, 146, 48)):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for r, a in [(54, 38), (32, 72), (16, 135)]:
        d.ellipse((tx - r, ty - r, tx + r, ty + r), fill=glow_rgb + (a,))
    img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(8)))
    di = ImageDraw.Draw(img)
    di.ellipse((tx - 12, ty - 8, tx + 12, ty + 10), fill=(52, 46, 58, 255), outline=(24, 18, 24, 255), width=3)
    di.ellipse((tx - 7, ty - 7, tx + 7, ty + 5), fill=glow_rgb + (255,))
    di.ellipse((tx - 3, ty - 4, tx + 3, ty + 1), fill=(255, 248, 204, 255))


def main():
    OUT_MAPS_DIR.mkdir(parents=True, exist_ok=True)
    W, H = 1280, 720

    # Load painted grounds, roads & environment props
    bt_grid = split_grid(Image.open(PAINTED_DIR / "biome_terrains.jpg").convert("RGB"), 2, 2, margin=6)
    cr_grid = split_grid(Image.open(PAINTED_DIR / "citadel_and_roads.jpg").convert("RGB"), 2, 2, margin=6)
    ep_grid = split_grid(Image.open(PAINTED_DIR / "env_props.jpg").convert("RGB"), 3, 2, margin=4)

    grounds = {
        "emerald_valley": bt_grid[0][0],
        "misty_marsh":    bt_grid[0][1],
        "frostpeak_pass": bt_grid[1][0],
        "ashen_caldera":  bt_grid[1][1],
        "obsidian_bastion": cr_grid[0][0],
    }
    warm_road = cr_grid[1][0]
    dark_road = cr_grid[1][1]

    props = {
        "oak_pine":     extract_transparent_from_white(ep_grid[0][0], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=True),
        "snow_pines":   extract_transparent_from_white(ep_grid[0][1], dist_thresh=34, sat_thresh=20, catch_interior_pure_white=False),
        "swamp_willow": extract_transparent_from_white(ep_grid[0][2], dist_thresh=48, sat_thresh=30, catch_interior_pure_white=True),
        "lava_rock":    extract_transparent_from_white(ep_grid[1][0], dist_thresh=48, sat_thresh=30),
    }
    # Desaturated cool obsidian rock variant for Obsidian Bastion
    arr_p = np.array(props["lava_rock"], dtype=np.float32)
    gray = 0.3 * arr_p[:, :, 0] + 0.5 * arr_p[:, :, 1] + 0.2 * arr_p[:, :, 2]
    arr_p[:, :, 0] = np.clip(arr_p[:, :, 0] * 0.42 + gray * 0.50, 0, 255)
    arr_p[:, :, 1] = np.clip(arr_p[:, :, 1] * 0.44 + gray * 0.50, 0, 255)
    arr_p[:, :, 2] = np.clip(arr_p[:, :, 2] * 0.56 + gray * 0.56, 0, 255)
    props["obsidian_rock"] = Image.fromarray(arr_p.astype(np.uint8), "RGBA")

    stage_styles: Dict[str, dict] = {
        "map_01_b": {"seed": 112, "road": warm_road, "prop": "oak_pine",      "rim": (72, 58, 36),  "count": 24, "scale": (76, 118), "gtint": (0.98, 1.03, 1.00), "rtint": (1.02, 1.00, 0.96), "special": "river_bridge"},
        "map_01_c": {"seed": 113, "road": warm_road, "prop": "oak_pine",      "rim": (54, 52, 32),  "count": 32, "scale": (82, 126), "gtint": (0.86, 0.96, 0.86), "rtint": (0.95, 0.92, 0.88), "special": "dense_forest"},
        "map_02_a": {"seed": 211, "road": warm_road, "prop": "swamp_willow",  "rim": (38, 46, 36),  "count": 24, "scale": (80, 122), "gtint": (0.92, 1.00, 0.98), "rtint": (0.86, 0.92, 0.84), "special": "marsh_causeway"},
        "map_02_c": {"seed": 213, "road": dark_road, "prop": "swamp_willow",  "rim": (46, 26, 36),  "count": 26, "scale": (84, 126), "gtint": (0.96, 0.78, 0.88), "rtint": (0.92, 0.80, 0.88), "special": "blood_marsh"},
        "map_03_a": {"seed": 311, "road": dark_road, "prop": "snow_pines",    "rim": (118, 138, 160),"count": 26, "scale": (78, 122), "gtint": (1.02, 1.02, 1.04), "rtint": (0.96, 0.98, 1.04), "special": "snow_ridge"},
        "map_03_c": {"seed": 313, "road": dark_road, "prop": "snow_pines",    "rim": (86, 118, 154), "count": 26, "scale": (80, 124), "gtint": (0.86, 0.95, 1.08), "rtint": (0.88, 0.96, 1.08), "special": "glacier_canyon"},
        "map_04_a": {"seed": 411, "road": dark_road, "prop": "lava_rock",     "rim": (52, 28, 22),  "count": 24, "scale": (70, 110), "gtint": (0.96, 0.92, 0.92), "rtint": (1.00, 0.88, 0.84), "special": "basalt_gorge"},
        "map_04_c": {"seed": 413, "road": dark_road, "prop": "lava_rock",     "rim": (72, 32, 18),  "count": 22, "scale": (72, 114), "gtint": (1.12, 0.96, 0.86), "rtint": (1.08, 0.88, 0.78), "special": "lava_warforge"},
        "map_05_a": {"seed": 511, "road": dark_road, "prop": "obsidian_rock", "rim": (34, 34, 48),  "count": 16, "scale": (64, 98),  "gtint": (0.94, 0.94, 1.00), "rtint": (0.88, 0.90, 1.00), "special": "outer_ramparts"},
        "map_05_b": {"seed": 512, "road": dark_road, "prop": "obsidian_rock", "rim": (44, 32, 68),  "count": 14, "scale": (62, 94),  "gtint": (0.92, 0.86, 1.12), "rtint": (0.88, 0.84, 1.10), "special": "rune_hall"},
    }

    manifest_path = ASSETS_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    sheets = manifest.pop("spritesheets")

    for mid in NEW_MAP_IDS:
        layout = parse_map_ts(mid)
        cfg = stage_styles[mid]
        smooth_paths = [sample_smooth_path(p) for p in layout["paths"]]
        slots = layout["slots"]
        landmark = layout["landmark"]

        # 1. Seamless mirror-tiled hand-painted ground with stage-specific color grading
        tile_sz = 460 if layout["biome"] in ("emerald_valley", "misty_marsh", "frostpeak_pass") else 420
        ground_img = mirror_tile(grounds[layout["biome"]], W, H, tile_size=tile_sz)
        ground_arr = np.array(ground_img, dtype=np.float32) * np.array(cfg["gtint"], dtype=np.float32)[None, None, :]
        macro = fbm_noise(H, W, seed=cfg["seed"], octaves=(48, 120, 260))
        ground_arr = np.clip(ground_arr * (0.90 + 0.18 * macro)[:, :, None], 0, 255)

        # Stage-specific ground features BEFORE road compositing!
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        if cfg["special"] == "river_bridge":
            # Sparkling sunlit Emerald Valley river curving across x ~ 640
            river_cx = 640.0 + 46.0 * np.sin(yy / 150.0)
            rdist = np.abs(xx - river_cx)
            water_m = np.clip((44.0 - rdist) / 10.0, 0.0, 1.0)
            bank_m = np.clip((58.0 - rdist) / 14.0, 0.0, 1.0) * (1.0 - water_m)
            ripple = fbm_noise(H, W, seed=cfg["seed"] + 5, octaves=(8, 22))
            water_col = np.array([46, 134, 168], dtype=np.float32) * (0.85 + 0.30 * ripple[:, :, None])
            # Shimmering foam crest along river banks
            foam = np.clip(1.0 - np.abs(rdist - 38.0) / 5.5, 0.0, 1.0) * 0.45
            water_col = water_col * (1.0 - foam[:, :, None]) + np.array([218, 246, 255]) * foam[:, :, None]
            ground_arr = ground_arr * (1.0 - bank_m[:, :, None] * 0.48) + np.array([154, 136, 94]) * (bank_m[:, :, None] * 0.48)
            ground_arr = ground_arr * (1.0 - water_m[:, :, None]) + water_col * water_m[:, :, None]
        elif cfg["special"] == "glacier_canyon":
            # Deep icy sapphire glacial crevasse shimmer
            crev = fbm_noise(H, W, seed=cfg["seed"] + 9, octaves=(18, 48))
            ice_vein = np.clip((0.36 - crev) * 4.5, 0.0, 0.65)
            ground_arr = ground_arr * (1.0 - ice_vein[:, :, None]) + np.array([86, 152, 206]) * ice_vein[:, :, None]
        elif cfg["special"] == "rune_hall":
            # Subtle deep-indigo arcane ambient glow (etched medieval rune seals composited below!)
            ground_arr = np.clip(ground_arr * np.array([0.92, 0.88, 1.08], dtype=np.float32)[None, None, :], 0, 255)

        # 2. Seamless hand-painted road texture masked along exact smooth quadratic-Bezier spline!
        road_tex = mirror_tile(cfg["road"], W, H, tile_size=260)
        road_arr = np.clip(np.array(road_tex, dtype=np.float32) * np.array(cfg["rtint"], dtype=np.float32)[None, None, :], 0, 255)

        spline_mask = np.zeros((H, W), dtype=np.uint8)
        for sp in smooth_paths:
            pts_np = np.array(sp, dtype=np.int32).reshape((-1, 1, 2))
            cv2.polylines(spline_mask, [pts_np], isClosed=False, color=255, thickness=3, lineType=cv2.LINE_8)
        dist_field = cv2.distanceTransform(np.where(spline_mask > 0, 0, 255).astype(np.uint8), cv2.DIST_L2, 5)

        wobble = (fbm_noise(H, W, seed=cfg["seed"] + 77, octaves=(10, 26)) - 0.5) * 6.5
        eff_dist = dist_field + wobble
        road_half_w = 29.0
        road_alpha = np.clip((road_half_w + 2.5 - eff_dist) / 6.5, 0.0, 1.0)
        rim_band = np.clip(1.0 - np.abs(eff_dist - (road_half_w + 3.0)) / 9.5, 0.0, 1.0) * (1.0 - road_alpha * 0.72)

        rim_col = np.array(cfg["rim"], dtype=np.float32)
        comp = ground_arr * (1.0 - rim_band[:, :, None] * 0.42) + rim_col * (rim_band[:, :, None] * 0.18)
        center_hi = np.clip(1.0 - dist_field / 18.0, 0.0, 1.0) * 0.08
        road_lit = np.clip(road_arr * (1.0 + center_hi[:, :, None]), 0, 255)
        comp = comp * (1.0 - road_alpha[:, :, None]) + road_lit * road_alpha[:, :, None]

        # Subtle sunken build-slot earth/stone clearing halo beneath each build pad
        for sx, sy in slots:
            sdist = np.hypot((xx - sx) / 1.15, yy - sy)
            pad_ao = np.clip((36.0 - sdist) / 16.0, 0.0, 1.0) * 0.22
            comp = comp * (1.0 - pad_ao[:, :, None]) + rim_col * (pad_ao[:, :, None] * 0.55)

        # Atmospheric edge vignette
        vx, vy = (xx - W * 0.5) / (W * 0.54), (yy - H * 0.5) / (H * 0.56)
        vig = np.clip(1.0 - 0.24 * (vx * vx + vy * vy), 0.68, 1.0)
        comp = np.clip(comp * vig[:, :, None], 0, 255).astype(np.uint8)
        img = Image.fromarray(comp, mode="RGB").convert("RGBA")

        # 3. Stage-specific bridges over river / marsh causeways & etched medieval rune seals
        if cfg["special"] == "river_bridge":
            for sp in smooth_paths:
                for i in range(len(sp) - 1):
                    x1, y1 = sp[i]
                    x2, y2 = sp[i + 1]
                    r1 = 640.0 + 46.0 * math.sin(y1 / 150.0)
                    r2 = 640.0 + 46.0 * math.sin(y2 / 150.0)
                    d1, d2 = x1 - r1, x2 - r2
                    if (d1 <= 0 <= d2) or (d2 <= 0 <= d1):
                        t = 0.5 if abs(d2 - d1) < 1e-6 else (-d1) / (d2 - d1)
                        ix = x1 + t * (x2 - x1)
                        iy = y1 + t * (y2 - y1)
                        ang = math.atan2(y2 - y1, x2 - x1)
                        draw_arched_stone_bridge(img, ix, iy, ang, length=116, width=68)
                        break
        elif cfg["special"] == "rune_hall":
            seal_src = Image.open(ASSETS_DIR / "turrets" / "rune_seal.png").convert("RGBA")
            s_arr = np.array(seal_src, dtype=np.float32)
            # Tint etched violet-cyan medieval sanctuary seal at subtle translucent floor opacity
            s_arr[:, :, 0] *= 0.72
            s_arr[:, :, 1] *= 0.45
            s_arr[:, :, 2] *= 1.00
            s_arr[:, :, 3] *= 0.28
            seal_tinted = Image.fromarray(np.clip(s_arr, 0, 255).astype(np.uint8), "RGBA")
            for rx, ry, rsz in [(640, 360, 260), (260, 360, 175), (1020, 360, 175)]:
                rs = seal_tinted.resize((rsz, rsz), Image.Resampling.LANCZOS)
                img.alpha_composite(rs, (rx - rsz // 2, ry - rsz // 2))
        elif cfg["special"] in ("marsh_causeway", "blood_marsh"):
            for sp in smooth_paths:
                for i in range(len(sp) - 1):
                    mx, my = (sp[i][0] + sp[i + 1][0]) * 0.5, (sp[i][1] + sp[i + 1][1]) * 0.5
                    if 320 < mx < 760 and math.hypot(sp[i + 1][0] - sp[i][0], sp[i + 1][1] - sp[i][1]) > 24:
                        ang = math.atan2(sp[i + 1][1] - sp[i][1], sp[i + 1][0] - sp[i][0])
                        draw_rotated_bridge(img, mx, my, ang, length=88, width=62)
                        break

        # 4. Scatter real hand-painted environmental props (strict clearance from roads, slots & landmarks!)
        rng = random.Random(cfg["seed"] * 37)
        prop_sprite = props[cfg["prop"]]
        placed: List[Tuple[float, float, float, bool]] = []
        candidates = [(rng.uniform(36, W - 115), rng.uniform(54, H - 18)) for _ in range(520)]
        for px, py in candidates:
            if len(placed) >= cfg["count"]:
                break
            if point_to_polylines_dist(px, py - 18, smooth_paths) < 76:
                continue
            if point_to_polylines_dist(px, py, smooth_paths) < 70:
                continue
            if any(math.hypot(px - sx, py - sy) < 76 for sx, sy in slots):
                continue
            if any(math.hypot(px - sx, (py - 22) - sy) < 70 for sx, sy in slots):
                continue
            if landmark and math.hypot(px - landmark[0], py - landmark[1]) < 86:
                continue
            if any(math.hypot(px - ox, py - oy) < (orad * 0.42 + 34) for ox, oy, orad, _ in placed):
                continue
            if cfg["special"] == "river_bridge" and abs(px - (640.0 + 46.0 * math.sin(py / 150.0))) < 74:
                continue
            near_edge = px < 220 or px > W - 240 or py < 145 or py > H - 140
            if not near_edge and rng.random() > (0.45 if cfg["special"] == "dense_forest" else 0.34):
                continue
            th = rng.uniform(cfg["scale"][0], cfg["scale"][1])
            placed.append((px, py, th, rng.random() < 0.5))

        placed.sort(key=lambda item: item[1])
        for px, py, th, fx in placed:
            draw_prop_with_shadow(img, prop_sprite, px, py, th, flip_x=fx)

        # 5. Atmospheric overlays & braziers for mood stages
        if cfg["special"] in ("marsh_causeway", "blood_marsh"):
            mist = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            md = ImageDraw.Draw(mist)
            mcol = (212, 92, 124, 34) if cfg["special"] == "blood_marsh" else (186, 226, 212, 34)
            for mx, my, mr in [(220, 145, 195), (960, 565, 215), (640, 120, 185)]:
                md.ellipse((mx - mr, my - mr * 0.45, mx + mr, my + mr * 0.45), fill=mcol)
            img.alpha_composite(mist.filter(ImageFilter.GaussianBlur(38)))
        elif cfg["special"] in ("outer_ramparts", "rune_hall", "lava_warforge"):
            bcol = (192, 98, 255) if cfg["special"] == "rune_hall" else (255, 138, 42)
            for bx, by in [(210, 96), (640, 88), (1060, 96), (210, 624), (1060, 624)]:
                if point_to_polylines_dist(bx, by, smooth_paths) >= 62 and all(math.hypot(bx - sx, by - sy) >= 64 for sx, sy in slots):
                    add_torch_brazier(img, bx, by, glow_rgb=bcol)

        # 6. Save lean APK-friendly quantized PNG (~250-350 KB each, keeping total public/assets well under 20 MB!)
        out_path = OUT_MAPS_DIR / f"{mid}.png"
        rgb_np = np.array(img.convert("RGB"))
        smooth_rgb = cv2.bilateralFilter(rgb_np, d=5, sigmaColor=24, sigmaSpace=24)
        q_img = Image.fromarray(smooth_rgb, mode="RGB").quantize(
            colors=96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
        )
        q_img.save(out_path, format="PNG", optimize=True)
        kb = out_path.stat().st_size / 1024
        manifest[f"map.{mid}"] = f"/assets/maps/{mid}.png"
        print(f"  Built {mid}.png ({layout['biome']:16s}, {cfg['special']:14s}) -> {kb:.0f} KB")

    manifest["spritesheets"] = sheets
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # Update ASSETS_CREDITS.md cleanly
    cred_path = ASSETS_DIR / "ASSETS_CREDITS.md"
    cred = cred_path.read_text(encoding="utf-8")
    if "build-region-maps.py" not in cred:
        cred = cred.replace(
            "All 6 smooth-spline biome maps (`map.map_01`..`map.endless`, `1280x720`)",
            "All 16 smooth-spline biome maps (`map.map_01`..`map.endless` + 10 campaign expansion stages via `tools/build-region-maps.py`, `1280x720`)",
        )
        cred_path.write_text(cred, encoding="utf-8")

    new_mb = sum((OUT_MAPS_DIR / f"{mid}.png").stat().st_size for mid in NEW_MAP_IDS) / (1024 * 1024)
    total_mb = sum(p.stat().st_size for p in ASSETS_DIR.rglob("*") if p.is_file()) / (1024 * 1024)
    print(f"Done! 10 new maps = {new_mb:.2f} MB, TOTAL public/assets = {total_mb:.2f} MB")


if __name__ == "__main__":
    main()
