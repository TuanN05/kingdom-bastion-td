import type {
  AchievementId,
  BiomeTheme,
  ElementalSynergyId,
  EnemyId,
  HeroId,
  MapId,
  MapLandmarkKind,
  SpellId,
  TechBranchId,
  TechNodeId,
  TowerId,
} from '@kingdom-bastion/shared';

// ============================================================================
// ENGLISH EXTRA METADATA (Lore, Commander Tips, Counter Tips, Placement Tips)
// ============================================================================

export const BIOME_LABELS_EN: Record<BiomeTheme, string> = {
  emerald_valley: 'Emerald Valley',
  misty_marsh: 'Misty Marsh',
  frostpeak_pass: 'Frostpeak Pass',
  ashen_caldera: 'Ashen Caldera',
  obsidian_bastion: 'Obsidian Bastion',
  eternal_siege: 'Eternal Citadel',
};

export const BIOME_LABELS_VI: Record<BiomeTheme, string> = {
  emerald_valley: 'Thung Lũng Ngọc Bích',
  misty_marsh: 'Đầm Lầy Sương Mù',
  frostpeak_pass: 'Đèo Đỉnh Băng',
  ashen_caldera: 'Miệng Núi Lửa Tro Tàn',
  obsidian_bastion: 'Pháo Đài Hắc Diện Thạch',
  eternal_siege: 'Thành Trì Vĩnh Cửu',
};

export const HERO_EXTRA_EN: Record<
  HeroId,
  { styleLabel: string; lore: string; tip: string }
> = {
  sir_roland: {
    styleLabel: 'Melee Tank',
    lore: 'Sworn Shield-Captain of the High Citadel, Sir Roland stood alone at the Emerald Bridge for three days against the first Goblin tide. Clad in runed bastion plate, he anchors frontlines and rallies garrison knights.',
    tip: 'Position Sir Roland just ahead of your Paladin Keep or Artillery killzone. Trigger Bastion Slam [E] when heavy armored brutes cluster together to stun and heal simultaneously.',
  },
  lyra: {
    styleLabel: 'Ranged Arcane',
    lore: 'Raised among the starlit canopies of the Silver Glades, Lyra Starwind weaves celestial energy into every fletched shaft. Her enchanted bow pierces dragonhide and cuts down soaring harpies before they reach the walls.',
    tip: 'Keep Lyra behind your frontline to safely snipe flying Harpies, Wyverns, and healers. Drop Starfall Volley [E] on tight corners to chill fast Dire Wolves and burst clustered waves.',
  },
  ignis: {
    styleLabel: 'Ranged Pyromancer',
    lore: 'Once an arch-scholar of the Ashen Caldera, Ignis bound a living ember spirit into his bronze staff. His splashing fireballs ignite entire columns and awaken devastating Inferno detonations.',
    tip: 'Pair Ignis with Hellfire Mortar or Arcane Spire to trigger rapid Inferno True-Damage explosions! Save Phoenix Nova [E] to obliterate dense late-wave rushes and Boss escorts.',
  },
};

export const ENEMY_COUNTER_TIPS_EN: Record<EnemyId, string> = {
  goblin: 'Counter: Artillery splash & Barracks choke points.',
  wolf: 'Counter: Barracks soldiers or Frost slow to intercept.',
  orc_knight: 'Counter: Mage Towers ignore armor; Barracks stall them.',
  golem: 'Counter: Arcane Spire, Marksman pierce & Paladin stall.',
  dark_acolyte: 'Counter: Archer Towers & Artillery physical fire.',
  wraith: 'Counter: Marksman & Artillery physical fire (cannot be blocked!).',
  harpy: 'Counter: Archer Towers, Mages, Lyra, or Ignis (Anti-Air).',
  wyvern: 'Counter: Marksman, Mage Spire, or Tesla Coil (Anti-Air).',
  shaman: 'Counter: Focus down fast with Marksman or Venom Ranger.',
  necromancer: 'Counter: Hellfire Mortar splash & Tesla chain lightning.',
  boss_warlord: 'Counter: Combine Shatter, Superconduct, Hero Ultimate & Meteor!',
};

export const SYNERGY_PLACEMENT_TIPS_EN: Record<ElementalSynergyId, string> = {
  shatter:
    'Place a Frost Sanctum at the front of a road bend with Heavy Howitzer, Hellfire Mortar, or Marksman overlapping its slow zone for massive +45% glacial shatters.',
  superconduct:
    'Build Venom Ranger beside a Tesla Coil along central choke points. Poisoned enemies struck by chain lightning lose 40% Armor & Magic Resist, melting Golems and Wyverns.',
  inferno:
    'Ignite clustered armored elites with Hellfire Mortar or Ignis, then detonate the burn using Arcane Spire or Sir Roland for armor-ignoring AoE True Damage.',
  holy_rally:
    'Rally Paladin Keep knights within 180px of Sir Roland or any Mage Spire to grant +25% Armor and 2× self-healing — holding even Boss Warlord assaults.',
};

export const LANDMARK_TIPS_EN: Record<MapLandmarkKind, string> = {
  scout_windmill:
    'Build high-DPS Archers and Mages near the Windmill and trigger Eagle Eyes right before tough fast or flying waves to extend their reach by +18%.',
  bog_snare:
    'Free to trigger! Activate Bog Snare as armored Orc Knights or swarms hit the swamp bend so your Artillery and Mages get 6 full seconds of 60% slow.',
  avalanche:
    'Time Glacial Avalanche when enemies pack into the northern frost pass — freezes for 2.2s, pushes foes back 60px, and primes instant Shatter combos!',
  magma_geyser:
    'Erupts automatically every 18s during combat, or trigger manually for 35g when heavy waves cross the central caldera to ignite Inferno chains.',
  royal_ballista:
    'Wait until the Warlord or high-HP Golems march down the central bastion approach — fires a piercing 380-damage bolt shredding 70% armor across the whole lane!',
};

export const MAP_DESCRIPTIONS_EN: Record<MapId, string> = {
  map_01: 'Green frontier valley guarding the outer approach to the Kingdom.',
  map_02: 'Twin foggy bridges converging in a treacherous swamp bend.',
  map_03: 'Winding alpine switchbacks overshadowed by perilous snow cliffs.',
  map_04: 'Twin volcanic rims converging over an active molten magma vent.',
  map_05: 'The dark iron citadel where Malakor leads the final siege.',
  endless: 'Three converging highways of the Eternal Citadel — hold out forever!',
};

// ============================================================================
// VIETNAMESE FULL GAME DATA TRANSLATIONS
// ============================================================================

export const TOWERS_VI: Record<TowerId, { name: string; description: string }> = {
  // Archer line
  archer_1: {
    name: 'Tháp Cung Thủ',
    description: 'Bắn nhanh và ổn định, hiệu quả trước bộ binh nhẹ và kẻ địch bay.',
  },
  archer_2: {
    name: 'Trạm Kiểm Lâm',
    description: 'Cung thủ lão luyện với tầm bắn xa hơn và tốc độ giương cung cao.',
  },
  archer_3: {
    name: 'Pháo Đài Thiện Xạ',
    description: 'Đội xạ thủ tinh nhuệ trút mưa tên chết chóc khắp chiến trường.',
  },
  archer_4a: {
    name: 'Xạ Thủ Thần Tiễn',
    description: 'Mũi tên tầm cực xa, xuyên giáp, chí mạng cao và có cơ hội kết liễu tức thì.',
  },
  archer_4b: {
    name: 'Cung Thủ Độc Tiễn',
    description: 'Bắn đa mục tiêu bằng tên độc gây sát thương chuẩn theo thời gian và làm chậm.',
  },

  // Barracks line
  barracks_1: {
    name: 'Trại Dân Quân',
    description: 'Huấn luyện 3 dân quân dũng cảm chặn bước tiến của kẻ địch đường bộ.',
  },
  barracks_2: {
    name: 'Đồn Bộ Binh Thép',
    description: 'Bộ binh mặc giáp thép vững vàng giữ các điểm nghẽn trước quái nặng.',
  },
  barracks_3: {
    name: 'Hiệp Sĩ Đường',
    description: 'Hiệp sĩ hoàng gia khoác giáp tấm phá tan mọi đợt xung phong.',
  },
  barracks_4a: {
    name: 'Thành Thánh Kỵ Sĩ',
    description: 'Thánh kỵ sĩ giáp cực dày có khả năng tự hồi máu bền bỉ ngay trong giao tranh.',
  },
  barracks_4b: {
    name: 'Hội Sát Thủ Bóng Đêm',
    description: 'Sát thủ linh hoạt né đòn cao, chí mạng chết người và cướp thêm vàng khi hạ gục.',
  },

  // Mage line
  mage_1: {
    name: 'Tháp Học Đồ',
    description: 'Bắn tia bí thuật bỏ qua giáp vật lý của kẻ địch.',
  },
  mage_2: {
    name: 'Điện Pháp Sư',
    description: 'Dẫn truyền ma pháp mạnh mẽ thiêu chảy các chiến binh giáp nặng.',
  },
  mage_3: {
    name: 'Đỉnh Tháp Đại Pháp Sư',
    description: 'Bậc thầy ma thuật phóng ra những luồng năng lượng hủy diệt.',
  },
  mage_4a: {
    name: 'Tháp Bí Thuật Tối Thượng',
    description: 'Tia hủy diệt xuyên kháng phép cực mạnh và định kỳ dịch chuyển kẻ địch lùi lại.',
  },
  mage_4b: {
    name: 'Thánh Điện Băng Giá',
    description: 'Nổ băng diện rộng làm chậm sâu và định kỳ đóng băng kẻ địch.',
  },

  // Artillery line
  artillery_1: {
    name: 'Pháo Cối Người Lùn',
    description: 'Đạn nổ gây sát thương lan nặng lên các đám đông kẻ địch đường bộ.',
  },
  artillery_2: {
    name: 'Đại Pháo Công Thành',
    description: 'Nòng pháo cỡ lớn tạo sóng xung kích rộng và uy lực hơn.',
  },
  artillery_3: {
    name: 'Lựu Pháo Hạng Nặng',
    description: 'Pháo hạng nặng nghiền nát các đợt quái đông nghịt chỉ trong vài loạt đạn.',
  },
  artillery_4a: {
    name: 'Pháo Cối Địa Ngục',
    description: 'Đạn núi lửa tầm xa thiêu đốt mặt đất, để lại vùng lửa cháy liên tục.',
  },
  artillery_4b: {
    name: 'Tháp Sét Tesla',
    description: 'Sét phép thuật phóng chuyền tối đa 4 mục tiêu — đánh trúng cả kẻ địch bay!',
  },
};

export const HEROES_VI: Record<
  HeroId,
  {
    name: string;
    title: string;
    description: string;
    styleLabel: string;
    lore: string;
    tip: string;
    skillName: string;
    skillDescription: string;
  }
> = {
  sir_roland: {
    name: 'Sir Roland',
    title: 'Khiên Vệ Thành Trì',
    description: 'Hiệp sĩ kiên cường chặn tối đa 2 kẻ địch, chịu đòn cực tốt và cổ vũ đồng minh gần bên.',
    styleLabel: 'Cận Chiến Chịu Đòn',
    lore: 'Đội trưởng Khiên Vệ của Đại Thành Trì, Sir Roland từng một mình giữ Cầu Ngọc Bích suốt ba ngày trước làn sóng Yêu Tinh đầu tiên. Khoác bộ giáp cổ ngữ, ông là điểm tựa bất khuất của tuyến đầu.',
    tip: 'Đặt Sir Roland ngay trước Thành Thánh Kỵ Sĩ hoặc vùng hỏa lực Pháo Đài. Kích hoạt Dậm Khiên Thành Trì [E] khi địch giáp nặng tụ đông để vừa làm choáng vừa hồi máu.',
    skillName: 'Dậm Khiên Thành Trì',
    skillDescription: 'Đập mạnh mặt đất quanh Sir Roland, gây sát thương diện rộng, làm choáng 2.5g, đẩy lùi và tự hồi máu.',
  },
  lyra: {
    name: 'Lyra Starwind',
    title: 'Thợ Săn Bí Thuật',
    description: 'Nữ cung thủ tầm xa tốc độ cao, bắn tên phép hạ gục cả mục tiêu bộ lẫn bay.',
    styleLabel: 'Tầm Xa Bí Thuật',
    lore: 'Trưởng thành dưới tán rừng ánh sao của Rừng Bạc, Lyra Starwind dệt ánh sáng tinh tú vào từng mũi tên. Cây cung ma thuật của cô xuyên thủng vảy rồng và hạ gục Yêu Nữ trên không trung.',
    tip: 'Giữ Lyra phía sau tuyến đầu để tỉa an toàn Yêu Nữ bay, Long Dực và Pháp Sư hồi máu. Tung Mưa Sao Băng [E] vào khúc cua để làm chậm Sói Hoang và dọn đám đông.',
    skillName: 'Mưa Sao Băng',
    skillDescription: 'Trút một loạt mũi tên tinh tú gây sát thương phép diện rộng lớn và làm chậm kẻ địch.',
  },
  ignis: {
    name: 'Ignis',
    title: 'Hỏa Pháp Sư',
    description: 'Đại pháp sư dung nham bắn cầu lửa nổ lan, thiêu đốt cả quân bộ lẫn quân bay.',
    styleLabel: 'Tầm Xa Hỏa Thuật',
    lore: 'Từng là đại học giả của Miệng Núi Lửa Tro Tàn, Ignis phong ấn linh hồn tàn lửa sống vào quyền trượng đồng. Những quả cầu lửa nổ lan của ông thắp bùng chuỗi nổ Địa Ngục Lửa kinh hoàng.',
    tip: 'Kết hợp Ignis với Pháo Cối Địa Ngục hoặc Tháp Bí Thuật để kích nổ Địa Ngục Lửa sát thương chuẩn liên tục! Dành Phượng Hoàng Bùng Nổ [E] cho đợt quái dày và hộ vệ của Trùm.',
    skillName: 'Phượng Hoàng Bùng Nổ',
    skillDescription: 'Triệu hồi phượng hoàng lửa quét ngang chiến trường, gây sát thương phép khổng lồ và để lại vùng lửa thiêu đốt.',
  },
};

export const ENEMIES_VI: Record<
  EnemyId,
  { name: string; shortName: string; description: string; counterTip: string }
> = {
  goblin: {
    name: 'Yêu Tinh Cướp Bóc',
    shortName: 'Yêu Tinh',
    description: 'Yếu ớt nhưng đông đảo, lao lên theo bầy đàn áp đảo tuyến phòng thủ.',
    counterTip: 'Khắc chế: Pháo Đài nổ lan & Doanh Trại chặn đường hẹp.',
  },
  wolf: {
    name: 'Sói Hoang Hung Dữ',
    shortName: 'Sói Hoang',
    description: 'Dã thú tốc độ tia chớp dễ dàng chạy lọt qua các tuyến đường bỏ trống.',
    counterTip: 'Khắc chế: Lính Doanh Trại chặn đường hoặc Tháp Băng làm chậm.',
  },
  orc_knight: {
    name: 'Chiến Binh Orc Giáp Sắt',
    shortName: 'Orc Giáp',
    description: 'Lớp giáp sắt dày chống đỡ tên bắn rất tốt nhưng cực yếu trước phép thuật.',
    counterTip: 'Khắc chế: Tháp Pháp Sư xuyên giáp; Doanh Trại giữ chân.',
  },
  golem: {
    name: 'Khổng Lồ Hắc Diện Thạch',
    shortName: 'Golem Đá',
    description: 'Người đá khổng lồ với sinh lực đồ sộ và lớp giáp cực dày.',
    counterTip: 'Khắc chế: Tháp Bí Thuật, Xạ Thủ xuyên giáp & Thánh Kỵ Sĩ chặn.',
  },
  dark_acolyte: {
    name: 'Tà Đồ Hắc Ám',
    shortName: 'Tà Đồ',
    description: 'Tín đồ được bảo hộ kháng phép mạnh, nhưng dễ bị sát thương vật lý hạ gục.',
    counterTip: 'Khắc chế: Tháp Cung Thủ & Pháo Đài sát thương vật lý.',
  },
  wraith: {
    name: 'Bóng Ma Oan Hồn',
    shortName: 'Bóng Ma',
    description: 'Ác linh kháng phép cao lướt xuyên qua lính doanh trại mà không bị chặn.',
    counterTip: 'Khắc chế: Xạ Thủ & Pháo Đài vật lý (không thể bị chặn!).',
  },
  harpy: {
    name: 'Yêu Nữ Bão Tố',
    shortName: 'Yêu Nữ',
    description: 'Quái vật bay nhanh lướt qua đầu lính bộ binh và đạn pháo cối.',
    counterTip: 'Khắc chế: Tháp Cung Thủ, Pháp Sư, Lyra hoặc Ignis (Phòng Không).',
  },
  wyvern: {
    name: 'Hắc Long Dực',
    shortName: 'Long Dực',
    description: 'Rồng có cánh giáp dày đòi hỏi Xạ Thủ Thần Tiễn hoặc Tháp Sét Tesla.',
    counterTip: 'Khắc chế: Xạ Thủ Thần Tiễn, Tháp Bí Thuật hoặc Tháp Sét Tesla.',
  },
  shaman: {
    name: 'Pháp Sư Huyết Tế',
    shortName: 'Huyết Tế',
    description: 'Định kỳ hồi máu cho đồng minh xung quanh; cần tập trung tiêu diệt sớm.',
    counterTip: 'Khắc chế: Tập trung hạ nhanh bằng Xạ Thủ Thần Tiễn hoặc Độc Tiễn.',
  },
  necromancer: {
    name: 'Tử Linh Pháp Sư',
    shortName: 'Tử Linh',
    description: 'Liên tục triệu hồi các đợt Yêu Tinh nô lệ ngay trên đường hành quân.',
    counterTip: 'Khắc chế: Pháo Cối Địa Ngục nổ lan & Sét chuyền Tesla.',
  },
  boss_warlord: {
    name: 'Malakor — Chiến Tướng Công Thành',
    shortName: 'Malakor',
    description: 'Bạo chúa tối cao của Binh Đoàn Hắc Diện. Đập nát tuyến thủ, làm choáng tháp và tăng tốc đồng minh.',
    counterTip: 'Khắc chế: Kết hợp Phá Băng, Siêu Dẫn, Tuyệt Kỹ Tướng & Thiên Thạch!',
  },
};

export const LANDMARKS_VI: Record<
  MapLandmarkKind,
  { name: string; description: string; tip: string }
> = {
  scout_windmill: {
    name: 'Cối Xay Trinh Sát',
    description: 'Kéo cờ hiệu canh gác thung lũng, tăng +18% tầm bắn cho tháp lân cận trong 18g.',
    tip: 'Xây Cung Thủ và Pháp Sư quanh Cối Xay rồi kích hoạt Mắt Đại Bàng trước các đợt quái bay hoặc nhanh để mở rộng tầm bắn +18%.',
  },
  bog_snare: {
    name: 'Cột Bẫy Đầm Lầy',
    description: 'Kích hoạt bùn lầy nhấn chìm khúc cua trung tâm, làm chậm địch bộ 60% trong 6g.',
    tip: 'Kích hoạt miễn phí! Bật Bẫy Đầm Lầy khi Orc Giáp hoặc bầy quái vào khúc cua để Pháo và Pháp Sư xả sát thương suốt 6 giây.',
  },
  avalanche: {
    name: 'Tuyết Lở Đỉnh Băng',
    description: 'Gây lở tuyết đóng băng kẻ địch 2.2g, đẩy lùi 60px và gây 90 sát thương chuẩn.',
    tip: 'Canh lúc kẻ địch tụ đông ở đèo phía bắc — vừa đóng băng 2.2g, đẩy lùi 60px vừa mở ngay chuỗi cộng hưởng Phá Băng!',
  },
  magma_geyser: {
    name: 'Mạch Phun Dung Nham',
    description: 'Phun dung nham tại giao lộ (hoặc tự phun mỗi 18g), gây 110 sát thương phép + thiêu đốt.',
    tip: 'Tự động phun mỗi 18g khi giao tranh, hoặc kích thủ công với 35v khi đợt quái nặng đi qua giao lộ để kích chuỗi Địa Ngục Lửa.',
  },
  royal_ballista: {
    name: 'Đại Nỏ Hoàng Gia',
    description: 'Bắn mũi tên khổng lồ xuyên suốt tuyến đường trung tâm, gây 380 sát thương xuyên 70% giáp.',
    tip: 'Chờ Trùm Malakor hoặc Golem máu dày tiến vào đại lộ trung tâm — một phát bắn xuyên thấu 380 sát thương phá 70% giáp cả hàng!',
  },
};

export const MAPS_VI: Record<
  MapId,
  { name: string; subtitle: string; description: string }
> = {
  map_01: {
    name: 'Thung Lũng Ngọc Bích',
    subtitle: 'Tiền Đồn Biên Cương',
    description: 'Thung lũng xanh rờn bảo vệ cửa ngõ đầu tiên tiến vào Vương Quốc.',
  },
  map_02: {
    name: 'Đầm Lầy Sương Mù',
    subtitle: 'Song Cầu Bùn Lầy',
    description: 'Hai cây cầu mù sương giao nhau tại khúc cua đầm lầy hiểm trở.',
  },
  map_03: {
    name: 'Đèo Đỉnh Băng',
    subtitle: 'Khúc Cua Vách Tuyết',
    description: 'Con đèo ngoằn ngoèo uốn lượn dưới vách băng tuyết luôn chực chờ sạt lở.',
  },
  map_04: {
    name: 'Miệng Núi Lửa Tro Tàn',
    subtitle: 'Lò Luyện Đá Nóng Chảy',
    description: 'Hai vành núi lửa hội tụ ngay trên mạch phun dung nham đang sôi sục.',
  },
  map_05: {
    name: 'Pháo Đài Hắc Diện Thạch',
    subtitle: 'Ngai Vàng Chiến Tướng',
    description: 'Thành trì sắt đen nơi Malakor đích thân chỉ huy trận công thành cuối cùng.',
  },
  endless: {
    name: 'Vây Hãm Vĩnh Cửu',
    subtitle: 'Ngã Ba Đại Thành Trì',
    description: 'Ba đại lộ hội tụ về Thành Trì Vĩnh Cửu — trụ vững qua vô tận đợt tấn công!',
  },
};

export const SYNERGIES_VI: Record<
  ElementalSynergyId,
  {
    name: string;
    title: string;
    triggerSummary: string;
    bonusDescription: string;
    placementTip: string;
  }
> = {
  shatter: {
    name: 'Phá Băng',
    title: 'Nứt Vỡ Băng Giá',
    triggerSummary: 'Kẻ địch bị Làm Chậm/Đóng Băng trúng đòn Pháo Đài hoặc Xạ Thủ Thần Tiễn',
    bonusDescription: '+45% sát thương cộng thêm và nổ mảnh băng diện rộng 75px.',
    placementTip:
      'Đặt Thánh Điện Băng Giá ở đầu khúc cua cùng Pháo Hạng Nặng, Pháo Địa Ngục hoặc Xạ Thủ Thần Tiễn phủ chồng tầm để kích nổ +45% Phá Băng.',
  },
  superconduct: {
    name: 'Siêu Dẫn',
    title: 'Hồ Quang Độc Tố',
    triggerSummary: 'Kẻ địch trúng Độc bị Tháp Sét Tesla phóng điện',
    bonusDescription: 'Phá 40% Giáp & Kháng Phép trong 4 giây.',
    placementTip:
      'Xây Cung Thủ Độc Tiễn cạnh Tháp Sét Tesla tại các điểm nghẽn trung tâm. Kẻ địch trúng độc bị sét đánh mất 40% Giáp & Kháng Phép, tan chảy cả Golem và Long Dực.',
  },
  inferno: {
    name: 'Địa Ngục Lửa',
    title: 'Bùng Nổ Dung Nham',
    triggerSummary: 'Kẻ địch đang Cháy trúng đòn Tháp Bí Thuật, Sir Roland hoặc Ignis',
    bonusDescription: 'Kích nổ Sát Thương Chuẩn diện rộng 70px và lan lửa sang kẻ địch lân cận.',
    placementTip:
      'Thiêu đốt đám đông giáp nặng bằng Pháo Cối Địa Ngục hoặc Ignis, sau đó kích nổ bằng Tháp Bí Thuật hoặc Sir Roland để gây Sát Thương Chuẩn xuyên mọi giáp.',
  },
  holy_rally: {
    name: 'Thánh Chiến',
    title: 'Thánh Quang Hộ Thể',
    triggerSummary: 'Thánh Kỵ Sĩ chiến đấu gần Sir Roland hoặc Tháp Pháp Sư (trong 180px)',
    bonusDescription: 'Tăng +25% Giáp và gấp 2× tốc độ hồi máu cho Thánh Kỵ Sĩ.',
    placementTip:
      'Tập kết Thánh Kỵ Sĩ trong phạm vi 180px quanh Sir Roland hoặc bất kỳ Tháp Pháp Sư nào để nhận +25% Giáp và hồi máu gấp đôi — chặn đứng cả Trùm Malakor.',
  },
};

export const SPELLS_VI: Record<SpellId, { name: string; description: string }> = {
  reinforcements: {
    name: 'Gọi Viện Binh',
    description: 'Triệu hồi 2 dân quân quả cảm tại bất kỳ điểm đường nào trong 15g để chặn địch.',
  },
  meteor_strike: {
    name: 'Mưa Thiên Thạch',
    description: 'Giáng 3 thiên thạch rực lửa gây sát thương chuẩn diện rộng cực lớn và thiêu đốt kẻ sống sót.',
  },
};

export const TECH_BRANCHES_VI: Record<
  TechBranchId,
  { name: string; description: string }
> = {
  archer: {
    name: 'Nghệ Thuật Xạ Tiễn',
    description: 'Tăng tầm bắn, độ chuẩn xác và đòn chí mạng cho toàn bộ Tháp Cung Thủ.',
  },
  barracks: {
    name: 'Cận Vệ Hoàng Gia',
    description: 'Gia cố giáp, sinh lực và tốc độ tái huấn luyện cho lính Doanh Trại.',
  },
  mage: {
    name: 'Tinh Thông Bí Pháp',
    description: 'Cường hóa pháp lực, tốc độ niệm chú và giảm giá xây Tháp Pháp Sư.',
  },
  artillery: {
    name: 'Kỹ Nghệ Công Thành',
    description: 'Mở rộng bán kính nổ, uy lực đạn pháo và bổ sung mảnh cháy.',
  },
  hero_spells: {
    name: 'Quyền Uy Thống Soái',
    description: 'Cường hóa Tướng, giảm hồi chiêu Phép và tăng ngân khố khởi chiến.',
  },
};

export const TECH_NODES_VI: Record<
  TechNodeId,
  { name: string; description: string }
> = {
  archer_t1: {
    name: 'Trường Cung Lông Vũ',
    description: '+10% tầm bắn cho tất cả Tháp Cung Thủ.',
  },
  archer_t2: {
    name: 'Mũi Tên Xuyên Thép',
    description: '+12% sát thương cơ bản cho tất cả Tháp Cung Thủ.',
  },
  archer_t3: {
    name: 'Bản Năng Mắt Diều Hâu',
    description: '+10% tỷ lệ chí mạng cho tất cả Tháp Cung Thủ.',
  },
  barracks_t1: {
    name: 'Thao Luyện Khắc Nghiệt',
    description: '+15% máu tối đa cho toàn bộ lính Doanh Trại.',
  },
  barracks_t2: {
    name: 'Tổng Động Viên Nhanh',
    description: '-20% thời gian hồi sinh cho lính Doanh Trại đã ngã xuống.',
  },
  barracks_t3: {
    name: 'Giáp Tấm Thành Trì',
    description: '+12% giáp vật lý cố định cho toàn bộ lính Doanh Trại.',
  },
  mage_t1: {
    name: 'Tụ Pháp Cổ Ngữ',
    description: '+10% sát thương cho tất cả Tháp Pháp Sư.',
  },
  mage_t2: {
    name: 'Dệt Chú Siêu Tốc',
    description: '+12% tốc độ đánh cho tất cả Tháp Pháp Sư.',
  },
  mage_t3: {
    name: 'Bảo Trợ Hội Pháp Sư',
    description: '-10% giá vàng xây dựng và nâng cấp cho tất cả Tháp Pháp Sư.',
  },
  artillery_t1: {
    name: 'Thuốc Nổ Đen Đậm Đặc',
    description: '+15% bán kính nổ lan cho Tháp Pháo Đài.',
  },
  artillery_t2: {
    name: 'Nòng Pháo Gia Cố',
    description: '+14% sát thương cho tất cả Tháp Pháo Đài.',
  },
  artillery_t3: {
    name: 'Đạn Cháy Thiêu Đốt',
    description: 'Đòn đánh Pháo Đài gây thêm +10 sát thương cháy mỗi giây trong 3g.',
  },
  hero_spells_t1: {
    name: 'Khí Phách Anh Hùng',
    description: '+15% máu tối đa và sát thương cho Tướng của bạn.',
  },
  hero_spells_t2: {
    name: 'Nhịp Độ Chiến Thuật',
    description: '-18% thời gian hồi chiêu cho Viện Binh và Mưa Thiên Thạch.',
  },
  hero_spells_t3: {
    name: 'Ngân Khố Hoàng Gia',
    description: '+60 vàng khởi đầu ở đầu mỗi trận chiến.',
  },
};

export const ACHIEVEMENTS_VI: Record<
  AchievementId,
  { title: string; description: string }
> = {
  first_victory: {
    title: 'Giữ Vững Tiền Đồn',
    description: 'Giành chiến thắng đầu tiên tại một ải Chiến Dịch.',
  },
  flawless_defender: {
    title: 'Phòng Thủ Hoàn Hảo',
    description: 'Chiến thắng bất kỳ ải Chiến Dịch nào mà còn nguyên 20 Máu Thành.',
  },
  shatter_master: {
    title: 'Bậc Thầy Phá Băng',
    description: 'Kích hoạt cộng hưởng Phá Băng 10 lần trong trận chiến.',
  },
  elemental_tactician: {
    title: 'Chiến Lược Gia Nguyên Tố',
    description: 'Kích hoạt ít nhất 3 loại cộng hưởng nguyên tố khác nhau trong một trận.',
  },
  boss_slayer: {
    title: 'Khắc Tinh Chiến Tướng',
    description: 'Đánh bại Malakor — Chiến Tướng Công Thành tại Pháo Đài Hắc Diện Thạch.',
  },
  heroic_champion: {
    title: 'Nhà Vô Địch Anh Hùng',
    description: 'Chinh phục bất kỳ bản đồ nào ở chế độ Thử Thách Anh Hùng.',
  },
  iron_will: {
    title: 'Ý Chí Thiết Giáp',
    description: 'Chinh phục bất kỳ bản đồ nào ở chế độ Thiết Giáp với tháp bị giới hạn.',
  },
  endless_survivor: {
    title: 'Vệ Binh Vĩnh Cửu',
    description: 'Trụ vững đến Đợt 15 trở lên trong chế độ Vây Hãm Vĩnh Cửu.',
  },
  unstoppable_streak: {
    title: 'Liên Sát Bất Khả Cản',
    description: 'Đạt chuỗi 10+ liên sát nhanh trong một trận chiến.',
  },
  grand_architect: {
    title: 'Đại Kiến Trúc Sư',
    description: 'Xây dựng hoặc nâng cấp 4 tháp tiến hóa Bậc 4 trong một trận.',
  },
  pyromancer_awakened: {
    title: 'Hỏa Pháp Sư Thức Tỉnh',
    description: 'Mở khóa Ignis — Hỏa Pháp Sư khi đạt tổng cộng 6 sao.',
  },
  landmark_strategist: {
    title: 'Bậc Thầy Địa Lợi',
    description: 'Kích hoạt công trình chiến trường 3 lần trong một trận đấu.',
  },
};
