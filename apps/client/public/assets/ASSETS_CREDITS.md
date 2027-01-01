# Kingdom Bastion TD — Assets Credits & Licenses

All visual and audio assets in **Kingdom Bastion TD** are either original project hand-painted artwork (CC0 1.0) or verified open-license community packs (**CC0 1.0**, **CC-BY 3.0**, **CC-BY-SA 3.0**), processed cleanly into `apps/client/public/assets/` via `tools/build-package-a-assets.py` and `tools/import-downloaded-assets.py`.

---

## 1. Hand-Painted Fantasy Key Art, Towers, Biome Maps, Props & Portraits
- **Original Kingdom Bastion TD Hand-Painted Master Sheets** (`assets-packs/painted-art/`):
  - `ui.title_bg` (`1280x720` sunset bastion splash art) and `ui.world_map_bg` (`1280x720` illustrated continent world map), `portrait.ignis`, 3 interactive map landmarks (`scout_windmill`, `royal_ballista`, `rune_shrine`), articulated Ignis the Pyromancer rig, `proj.fireball`, and `vfx.phoenix` (`tools/build-package-bc-assets.py`)
  - All 41 tower sprites (`tower.slot`, `tower.archer_1..4b`, `tower.barracks_1..4b`, `tower.mage_1..4b`, `tower.artillery_1..4b`, plus the 4 expansion archetypes `tower.frost_1..4b`, `tower.tesla_1..4b`, `tower.alchemist_1..4b`, `tower.sun_1..4b` from `sheet_new_towers_frost_tesla.jpg` & `sheet_new_towers_alchemist_sun.jpg` via `tools/build-towers-enemies-v2.py`, all `192x192` RGBA, plus 6 open-top battle bases, 6 rotating turrets/crystals, 4 painterly mini archers, and `topper.rune_seal`)
  - 10 hand-painted signature regional enemy sprites (`enemy.forest_troll`, `enemy.goblin_sapper`, `enemy.bog_stalker`, `enemy.plague_toad`, `enemy.frost_yeti`, `enemy.ice_banshee`, `enemy.magma_hound`, `enemy.ember_brute`, `enemy.obsidian_knight`, `enemy.void_drake`, `128x128` RGBA from `sheet_region_enemies_1_3.jpg` & `volcanic_enemies_sprite_sheet.jpg` via `tools/build-towers-enemies-v2.py`)
  - All 16 smooth-spline biome maps (`map.map_01`..`map.endless` + 10 campaign expansion stages via `tools/build-region-maps.py`, `1280x720`) composited from hand-painted biome grounds, wagon/basalt roads, trees, snow pines, swamp willows, volcanic rocks, and gatehouse
  - High-resolution portraits (`portrait.sir_roland`, `portrait.lyra`, `portrait.boss_warlord`, `256x256`) and battlefield props (`prop.bastion_gate`, `prop.spawn_portal`)
  - Projectiles (`proj.*`, including `proj.acid_flask` and `proj.sun_beam` `48x48` RGBA) and UI icons (`icon.*`)
  - Articulated 4× supersampled painterly Hero parts (`apps/client/public/assets/heroes/*.png`: Sir Roland & Lyra bodies, capes, legs, weapons, memorials, and `vfx.hero_cleave` via `tools/build-hero-overhaul.py`)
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
