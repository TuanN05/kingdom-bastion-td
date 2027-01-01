import type {
  AchievementId,
  BiomeTheme,
  ElementalSynergyId,
  EnemyId,
  HeroId,
  MapId,
  MapLandmarkKind,
  RegionId,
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
  ashen_caldera: 'Lòng Chảo Tro Tàn',
  obsidian_bastion: 'Thành Trì Hắc Diện',
  eternal_siege: 'Vết Nứt Hư Không',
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
  forest_troll: 'Counter: Focus with Sun Sanctum, Marksman, or Plague Alchemist poison.',
  goblin_sapper: 'Counter: Barracks stall, Frost slow, or Artillery/Alchemist splash.',
  bog_stalker: 'Counter: Archer Towers, Plague Alchemist, or Barracks physical hits.',
  plague_toad: 'Counter: Mage Towers, Frost Spire, or Sun Sanctum true damage.',
  frost_yeti: 'Counter: Arcane Spire, Sun Sanctum, or Paladin Keep stall.',
  ice_banshee: 'Counter: Archer Towers, Marksman, or Sun Sanctum (Anti-Air, unblockable!).',
  magma_hound: 'Counter: Barracks stall, Frost slow, and Archer physical fire.',
  ember_brute: 'Counter: Sun Sanctum True Damage, Plague Alchemist poison, or Superconduct shred!',
  obsidian_knight: 'Counter: Sun Sanctum True Damage, Arcane Spire pierce, & Superconduct.',
  void_drake: 'Counter: Sun Sanctum, Marksman, Storm Conduit, or Superconduct (Anti-Air!).',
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
  map_01_b: 'Arched stone crossing where wolf packs rush the eastern farmlands.',
  map_01_c: 'Fortified woodland gate where twin raider trails converge before the First Seal.',
  map_02_a: 'Poisoned sunken stone road haunted by Blood Shamans.',
  map_02: 'Twin foggy bridges converging in a treacherous swamp bend.',
  map_02_c: 'Sunken necrotic sanctum ringed by twin ritual causeways.',
  map_03_a: 'Wind-scoured alpine outpost under dual mountain assault.',
  map_03: 'Winding alpine switchbacks overshadowed by perilous snow cliffs.',
  map_03_c: 'Ice-bound fortress beneath an overhanging upper glacier shelf.',
  map_04_a: 'Smoking basalt cliffs funneling armored juggernauts into a narrow gorge.',
  map_04: 'Twin volcanic rims converging over an active molten magma vent.',
  map_04_c: 'Malakor’s obsidian foundry where newly forged Golems march from the crucible.',
  map_05_a: 'Outer curtain walls battered along twin obsidian siege ramps.',
  map_05_b: 'Three eclipse-lit runic aisles leading straight to the throne room doors.',
  map_05: 'The dark iron citadel where Malakor leads the final siege.',
  endless: 'Three converging astral roads pouring infinite waves from every frontier!',
};

export const PROLOGUE_VI: {
  title: string;
  subtitle: string;
  summary: string;
} = {
  title: 'Đêm Nhật Thực Hắc Diện',
  subtitle: 'Ngũ Ấn Thái Cổ Vỡ Tan',
  summary:
    'Dưới vầng trăng đen kịt, Chiến Tướng Công Thành Malakor đã đánh vỡ Ngũ Ấn Thái Cổ phong ấn biên cương. Từ thung lũng xanh đến lò rèn núi lửa, Quân Đoàn Thành Trì tiến về phương Đông để tái rèn từng phong ấn trước khi bóng tối nuốt chửng vương quốc.',
};

export const REGIONS_VI: Record<
  RegionId,
  {
    name: string;
    eventTitle: string;
    chronicle: string;
    milestoneNote: string;
  }
> = {
  region_01: {
    name: 'Thung Lũng Ngọc Bích',
    eventTitle: 'Đêm Đốt Lửa Biên Ải',
    chronicle:
      'Bầy Yêu Tinh và Sói Hoang tràn qua Ấn Thái Cổ thứ nhất đã vỡ, thiêu rụi các chòi canh dọc con đường ven sông. Sir Roland hiệu triệu đội quân biên phòng giữ vững cầu đá và đẩy lùi quân cướp ra khỏi Cổng Rừng Già.',
    milestoneNote:
      'Khôi phục Ấn Thái Cổ I — Sir Roland giải phóng tuyến tiếp vận biên cương mở đường về phương Đông.',
  },
  region_02: {
    name: 'Đầm Lầy Sương Mù',
    eventTitle: 'Lời Nguyền Huyết Nguyệt',
    chronicle:
      'Làn sương độc phủ kín các con đê ngập nước khi Pháp Sư Huyết Tế và Tử Linh Pháp Sư gọi dậy đạo quân lãng quên từ bùn sâu. Lyra Starwind trinh sát song cầu, dẫn đường mưa tên bí thuật thanh tẩy Đàn Tế Đầm Lầy.',
    milestoneNote:
      'Thanh tẩy Ấn Thái Cổ II — Lyra Starwind xua tan sương tử linh, mở lối lên dãy núi tuyết phương Bắc.',
  },
  region_03: {
    name: 'Đèo Đỉnh Băng',
    eventTitle: 'Cơn Thịnh Nộ Cổ Băng',
    chronicle:
      'Hắc Long Dực sà xuống từ những đỉnh núi bão tuyết trong khi Bóng Ma lướt xuyên qua tường thành đóng băng dọc sống núi cao. Chỉ hỏa lực chéo kỷ luật khắp các khúc cua mới giành lại được Thành Băng Vĩnh Cửu.',
    milestoneNote:
      'Tái rèn Ấn Thái Cổ III — Ngọn hải đăng Đèo Đỉnh Băng bừng sáng trở lại giữa trời bão tuyết.',
  },
  region_04: {
    name: 'Lòng Chảo Tro Tàn',
    eventTitle: 'Lò Rèn Hỏa Ngục Thức Tỉnh',
    chronicle:
      'Sâu trong vành núi lửa, lò rèn của Malakor ngày đêm đúc ra Khổng Lồ Hắc Diện Thạch nhờ những mạch dung nham sôi sục. Hỏa Pháp Sư Ignis gia nhập đội tiên phong, xoay ngược ngọn lửa lòng chảo thiêu rụi binh đoàn sắt đá.',
    milestoneNote:
      'Thắp sáng Ấn Thái Cổ IV — Ignis đánh sập Lõi Lò Chiến Hỏa, phơi bày Thành Trì Hắc Diện phía trước.',
  },
  region_05: {
    name: 'Thành Trì Hắc Diện',
    eventTitle: 'Cuộc Vây Thành Tận Thế',
    chronicle:
      'Dưới bầu trời nhật thực sừng sững pháo đài đen của Chiến Tướng Malakor, được canh giữ bởi song lộ công thành và Đại Sảnh Cổ Ngữ Vỡ. Mọi tháp canh, cộng hưởng và anh hùng phải hợp lực cho trận quyết chiến trước ngai vàng.',
    milestoneNote:
      'Hoàn tất Ấn Thái Cổ V — Malakor gục ngã, Đêm Nhật Thực Hắc Diện tan biến trên toàn vương quốc.',
  },
  region_rift: {
    name: 'Vết Nứt Hư Không',
    eventTitle: 'Dư Chấn Sau Phong Ấn',
    chronicle:
      'Tại nơi các mảnh phong ấn rỉ máu vào màn tinh giới, một vết nứt không gian trút xuống vô tận đợt quân từ mọi chiến tuyến. Hãy thử thách thành trì tối thượng của bạn trước cuộc vây hãm bất tận để khắc tên vào truyền thuyết.',
    milestoneNote:
      'Vết Nứt không bao giờ khép hoàn toàn — huyền thoại được viết bằng số đợt bạn trụ vững.',
  },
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

  // Frost Spire line
  frost_1: {
    name: 'Tượng Đài Băng Giá',
    description: 'Dẫn truyền cổ ngữ lạnh giá làm chậm cả địch bộ lẫn địch bay ngay từ Bậc 1.',
  },
  frost_2: {
    name: 'Tháp Băng Tinh',
    description: 'Mũi nhọn pha lê khoét sâu giá lạnh và mở đường kích hoạt cộng hưởng Phá Băng.',
  },
  frost_3: {
    name: 'Đỉnh Tháp Bão Tuyết',
    description: 'Phóng băng tiễn nổ lan làm chậm toàn bộ đội hình kẻ địch.',
  },
  frost_4a: {
    name: 'Băng Đế Tối Thượng',
    description: 'Cột băng khổng lồ nổ lạnh diện rộng, đóng băng định kỳ và tê liệt đại quân địch.',
  },
  frost_4b: {
    name: 'Thương Băng Xuyên Phá',
    description: 'Thương băng xuyên kháng phép chí mạng cao và kích nổ Phá Băng cực mạnh.',
  },

  // Storm Conduit (Tesla) line
  tesla_1: {
    name: 'Trụ Tia Chớp',
    description: 'Phóng hồ quang sét chuyền tối đa 2 mục tiêu đường bộ hoặc bay.',
  },
  tesla_2: {
    name: 'Tháp Bão Điện',
    description: 'Cuộn đồng khuếch đại phóng sét nhảy qua 3 kẻ địch mỗi lần kích nổ.',
  },
  tesla_3: {
    name: 'Tháp Dẫn Sét Cuồng Phong',
    description: 'Tháp cao áp thiêu cháy bầy quái đông và quái bay cùng lúc.',
  },
  tesla_4a: {
    name: 'Lôi Vương Đỉnh Tháp',
    description: 'Trụ sấm sét tối thượng phóng chuyền tới 6 mục tiêu với độ suy hao cực thấp.',
  },
  tesla_4b: {
    name: 'Tụ Điện Hồ Quang',
    description: 'Tia sét quá tải gây chí mạng mạnh và sốc điện làm chậm kẻ địch tinh nhuệ.',
  },

  // Plague Alchemist line
  alchemist_1: {
    name: 'Tháp Luyện Độc',
    description: 'Ném bình axit nổ lan xuyên giáp và gây sát thương độc chuẩn theo thời gian.',
  },
  alchemist_2: {
    name: 'Phòng Bào Chế Độc Dược',
    description: 'Độc dược tinh luyện ăn mòn đội hình giáp nặng và mồi chuỗi Siêu Dẫn.',
  },
  alchemist_3: {
    name: 'Vạc Dịch Hạch',
    description: 'Vạc nọc độc sôi sục ăn mòn giáp, đầu độc và làm chậm đám đông địch.',
  },
  alchemist_4a: {
    name: 'Đại Giả Kim Dịch Hạch',
    description: 'Bậc thầy độc tố gây sát thương độc chuẩn cực lớn kèm xuyên giáp nặng.',
  },
  alchemist_4b: {
    name: 'Hỏa Kim Sư',
    description: 'Bom giả kim dễ cháy phủ lửa và độc diện rộng, kích nổ Địa Ngục Lửa liên hoàn.',
  },

  // Sun Sanctum line
  sun_1: {
    name: 'Đền Thờ Thái Dương',
    description: 'Hội tụ tia nắng tinh khiết gây Sát Thương Chuẩn bỏ qua mọi giáp và kháng phép.',
  },
  sun_2: {
    name: 'Hải Đăng Mặt Trời',
    description: 'Gương tụ quang thiêu đốt kẻ địch song kháng bằng sát thương chuẩn và lửa mặt trời.',
  },
  sun_3: {
    name: 'Lăng Kính Bình Minh',
    description: 'Thánh điện lăng kính tầm xa đốt xuyên những lớp phòng ngự Hắc Diện cứng nhất.',
  },
  sun_4a: {
    name: 'Đài Quang Huy Tối Thượng',
    description: 'Thương ánh sáng gây sát thương chuẩn cực lớn, thiêu đốt và có tỷ lệ trừng phạt tức thì.',
  },
  sun_4b: {
    name: 'Tháp Chuông Thánh Điện',
    description: 'Rung sóng ánh sáng gây sát thương chuẩn nổ lan, làm chậm và thu thêm +4 vàng khi hạ gục.',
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
  forest_troll: {
    name: 'Quỷ Khổng Lồ Rêu Xanh',
    shortName: 'Quỷ Rêu',
    description: 'Gã khổng lồ rừng già có lớp da tái sinh liên tục hồi máu cho bản thân và đồng minh lân cận.',
    counterTip: 'Khắc chế: Tập trung dồn sát thương bằng Thánh Đường Mặt Trời, Xạ Thủ hoặc Độc.',
  },
  goblin_sapper: {
    name: 'Yêu Tinh Công Binh',
    shortName: 'Công Binh',
    description: 'Tên yêu tinh ôm thùng thuốc nổ lao điên cuồng theo bầy trên đường thung lũng.',
    counterTip: 'Khắc chế: Doanh Trại chặn đường, Tháp Băng làm chậm hoặc Pháo/Giả Kim nổ lan.',
  },
  bog_stalker: {
    name: 'Kẻ Rình Rập Đầm Lầy',
    shortName: 'Rình Đầm',
    description: 'Thú săn mồi đầm lầy ẩn trong sương mù, chạy cực nhanh và kháng phép thuật tốt.',
    counterTip: 'Khắc chế: Tháp Cung Thủ, Giả Kim Độc hoặc sát thương vật lý Doanh Trại.',
  },
  plague_toad: {
    name: 'Cóc Dịch Hạch',
    shortName: 'Cóc Độc',
    description: 'Quái thú đầm lầy da dày tiết dịch đột biến hồi máu cho lũ quái đầm lầy xung quanh.',
    counterTip: 'Khắc chế: Tháp Pháp Sư, Tháp Băng hoặc Sát Thương Chuẩn Mặt Trời.',
  },
  frost_yeti: {
    name: 'Người Tuyết Đỉnh Băng',
    shortName: 'Người Tuyết',
    description: 'Quái nhân núi băng khổng lồ khoác lớp da phủ băng và giáng đòn cận chiến nghiền xương.',
    counterTip: 'Khắc chế: Tháp Bí Thuật, Thánh Đường Mặt Trời hoặc Thánh Kỵ Sĩ chặn đường.',
  },
  ice_banshee: {
    name: 'Oan Hồn Băng Giá',
    shortName: 'Oan Hồn Băng',
    description: 'Bóng ma băng gào thét bay lơ lửng vượt qua mọi rào chắn và kháng phép rất mạnh.',
    counterTip: 'Khắc chế: Tháp Cung Thủ, Xạ Thủ Thần Tiễn hoặc Mặt Trời (Phòng Không, xuyên chặn!).',
  },
  magma_hound: {
    name: 'Chó Săn Dung Nham',
    shortName: 'Chó Lửa',
    description: 'Thú săn núi lửa rực cháy chạy nước rút xuyên màn tro với khả năng kháng nguyên tố cao.',
    counterTip: 'Khắc chế: Doanh Trại chặn đường, Tháp Băng làm chậm và hỏa lực vật lý Cung Thủ.',
  },
  ember_brute: {
    name: 'Khổng Lồ Dung Nham',
    shortName: 'Khổng Lồ Lửa',
    description: 'Chiến binh xỉ thép sở hữu song kháng vật lý và phép thuật; yếu trước Sát Thương Chuẩn và Độc.',
    counterTip: 'Khắc chế: Thánh Đường Mặt Trời (Sát Thương Chuẩn), Giả Kim Độc hoặc phá giáp Siêu Dẫn!',
  },
  obsidian_knight: {
    name: 'Hắc Kỵ Sĩ Hắc Diện',
    shortName: 'Hắc Kỵ Sĩ',
    description: 'Chiến binh tinh nhuệ của Malakor mặc giáp Hắc Diện dày đặc và hô vang tăng tốc đồng minh.',
    counterTip: 'Khắc chế: Thánh Đường Mặt Trời, Tháp Bí Thuật xuyên kháng & Siêu Dẫn.',
  },
  void_drake: {
    name: 'Rồng Nhật Thực',
    shortName: 'Rồng Hư Không',
    description: 'Quái thú có cánh tối thượng của Đêm Nhật Thực với vảy giáp cứng và lá chắn bí thuật.',
    counterTip: 'Khắc chế: Thánh Đường Mặt Trời, Xạ Thủ Thần Tiễn, Tháp Sét hoặc Siêu Dẫn (Phòng Không!).',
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
  { name: string; subtitle: string; description: string; storyDispatch: string }
> = {
  map_01: {
    name: 'Thung Lũng Ngọc Bích',
    subtitle: 'Tiền Đồn Biên Cương',
    description: 'Thung lũng xanh rờn bảo vệ cửa ngõ đầu tiên tiến vào Vương Quốc.',
    storyDispatch: 'Các chòi canh biên ải đồng loạt đốt lửa báo động khi bầy Yêu Tinh tràn vào đường thung lũng.',
  },
  map_01_b: {
    name: 'Cầu Đá Ngọc Bích',
    subtitle: 'Nhịp Cầu Sông Đông',
    description: 'Cây cầu vòm đá nơi bầy sói hoang và cướp tràn xuống vùng đồng bằng phía Đông.',
    storyDispatch: 'Bầy sói và toán cướp lao qua nhịp cầu vòm đá trấn giữ vùng nông trại phía Đông.',
  },
  map_01_c: {
    name: 'Cổng Rừng Già',
    subtitle: 'Biên Giới Hoang Dã',
    description: 'Cổng rừng kiên cố nơi hai đường mòn hội tụ ngay trước Ấn Thái Cổ thứ nhất.',
    storyDispatch: 'Giữ vững cổng gỗ kiên cố nơi hai đường mòn hội tụ trước khi địch chạm tới Ấn thứ nhất.',
  },
  map_02_a: {
    name: 'Đê Đá Ô Uế',
    subtitle: 'Con Đường Ngập Lụt',
    description: 'Con đê đá ngập sương nơi Pháp Sư Huyết Tế hồi máu cho bầy quái tiến quân.',
    storyDispatch: 'Tiến vào vùng đầm độc nơi Pháp Sư Huyết Tế vừa hành quân vừa hồi máu dọc con đê ngập.',
  },
  map_02: {
    name: 'Đầm Lầy Sương Mù',
    subtitle: 'Song Cầu Bùn Lầy',
    description: 'Hai cây cầu mù sương giao nhau tại khúc cua đầm lầy hiểm trở.',
    storyDispatch: 'Tà đồ và quái thú từ hai lối đầm lầy hội tụ về cây cầu ván trung tâm.',
  },
  map_02_c: {
    name: 'Đàn Tế Đầm Lầy',
    subtitle: 'Thánh Đường Tử Linh',
    description: 'Thánh đường chìm trong bùn với hai vòng nghi lễ chia tách đạo quân hắc ám.',
    storyDispatch: 'Tử Linh Pháp Sư chia quân bao vây hai vòng đàn tế chìm để phá vỡ Ấn thứ hai.',
  },
  map_03_a: {
    name: 'Tiền Đồn Tuyết Rơi',
    subtitle: 'Sống Núi Gió Rét',
    description: 'Tiền đồn vùng cao hứng chịu bão tuyết cùng hai mũi tấn công giáp nặng và quái bay.',
    storyDispatch: 'Bão tuyết quét qua tiền đồn núi cao khi quân giáp nặng và quái bay công kích cả hai ngả.',
  },
  map_03: {
    name: 'Đèo Đỉnh Băng',
    subtitle: 'Khúc Cua Vách Tuyết',
    description: 'Con đèo ngoằn ngoèo uốn lượn dưới vách băng tuyết luôn chực chờ sạt lở.',
    storyDispatch: 'Bóng Ma và Long Dực thử thách đồng thời tuyến sống núi cao lẫn các khúc cua bên dưới.',
  },
  map_03_c: {
    name: 'Thành Băng Vĩnh Cửu',
    subtitle: 'Cổng Sông Băng',
    description: 'Pháo đài băng giá trấn giữ hẻm núi ngoằn ngoèo dưới thềm băng treo.',
    storyDispatch: 'Bảo vệ cánh cổng băng nơi thềm sông băng phía trên vươn qua hẻm núi uốn lượn bên dưới.',
  },
  map_04_a: {
    name: 'Hẻm Núi Bazan',
    subtitle: 'Khe Tro Mịt Mù',
    description: 'Vách đá bazan nghi ngút khói dẫn quân giáp nặng đổ vào khe núi hẹp.',
    storyDispatch: 'Tiến xuống vách bazan mù khói nơi binh đoàn sắt đá hội tụ vào khe núi lửa chật hẹp.',
  },
  map_04: {
    name: 'Lòng Chảo Tro Tàn',
    subtitle: 'Lò Luyện Đá Nóng Chảy',
    description: 'Hai vành núi lửa hội tụ ngay trên mạch phun dung nham đang sôi sục.',
    storyDispatch: 'Khe nứt dung nham chia đôi đạo quân giáp sắt quanh hòn đảo hắc diện đang sôi sục.',
  },
  map_04_c: {
    name: 'Lõi Lò Chiến Hỏa',
    subtitle: 'Xưởng Đúc Hắc Diện',
    description: 'Hai nhánh lò đúc dung nham nơi những Khổng Lồ Đá mới rèn bước ra chiến trường.',
    storyDispatch: 'Đập tan hai nhánh lò rèn dung nham của Malakor nơi Golem vừa đúc tràn ra khỏi lò.',
  },
  map_05_a: {
    name: 'Ngoại Thành Hắc Diện',
    subtitle: 'Đường Công Thành',
    description: 'Tuyến tường ngoài oằn mình trước binh đoàn tinh nhuệ đổ xuống hai dốc đá đen.',
    storyDispatch: 'Xuyên phá tuyến tường ngoài nơi quân tinh nhuệ tràn xuống hai con dốc hắc diện.',
  },
  map_05_b: {
    name: 'Đại Sảnh Cổ Ngữ Vỡ',
    subtitle: 'Hành Lang Nội Thành',
    description: 'Ba hành lang cổ ngữ dưới ánh nhật thực dẫn thẳng tới cánh cửa ngai vàng.',
    storyDispatch: 'Ba hành lang nhuộm ánh nhật thực dồn tà pháp sư và Golem về thẳng cửa phòng ngai.',
  },
  map_05: {
    name: 'Thành Trì Hắc Diện',
    subtitle: 'Ngai Vàng Chiến Tướng',
    description: 'Thành trì sắt đen nơi Malakor đích thân chỉ huy trận công thành cuối cùng.',
    storyDispatch: 'Malakor đích thân dẫn cận vệ tinh nhuệ trong trận quyết chiến dưới Đêm Nhật Thực Hắc Diện.',
  },
  endless: {
    name: 'Vết Nứt Hư Không',
    subtitle: 'Chân Trời Vô Tận',
    description: 'Ba đại lộ tinh giới trút vô tận đợt quân từ mọi chiến tuyến về ngã ba thành trì.',
    storyDispatch: 'Ba đại lộ tinh giới hội tụ trút xuống vô tận đợt quân từ khắp mọi vùng đất.',
  },
};

export const WAVE_ANNOUNCEMENTS_VI: Record<string, string> = {
  // Region 1
  'Goblin scouts approach the valley!': 'Trinh sát Yêu Tinh đang tiến vào thung lũng!',
  'Armored Orc Ironclads march — build Mage towers!': 'Orc Giáp Sắt hành quân — hãy xây Tháp Pháp Sư!',
  'Gale Harpies overhead — Archers and Mages can hit flyers!': 'Yêu Nữ Bão Tố trên cao — Cung Thủ và Pháp Sư có thể bắn địch bay!',
  'Final Assault on Emerald Valley!': 'Đợt Tổng Tấn Công cuối vào Thung Lũng Ngọc Bích!',
  'Raiders rush the stone crossing!': 'Quân cướp đang lao tới Cầu Đá Ngọc Bích!',
  'Warband Charge across Emerald Bridge!': 'Đoàn quân cướp xung phong qua Cầu Đá Ngọc Bích!',
  'Raiders flank Timberline Gate from north and south!': 'Quân cướp đánh bọc sườn Cổng Rừng Già từ cả Bắc lẫn Nam!',
  'Region I Climax — Reclaim the First Elder Seal!': 'Quyết Chiến Vùng I — Giành lại Ấn Thái Cổ Thứ Nhất!',

  // Region 2
  'Mist creeps across the sunken causeway!': 'Sương mù lan tràn khắp con đê ngập nước!',
  'Marsh Cultists surge down the Blighted Causeway!': 'Tà đồ đầm lầy ồ ạt tràn xuống Đê Đá Ô Uế!',
  'Raiders emerge from both swamp trails!': 'Kẻ địch xuất hiện đồng thời từ cả hai lối đầm lầy!',
  'Dark Acolytes resist magic — counter with Archers or Artillery!': 'Tà Đồ kháng phép mạnh — hãy khắc chế bằng Cung Thủ hoặc Pháo Đài!',
  'The Mire Horde surges across the bridges!': 'Binh đoàn bùn lầy tràn qua song cầu!',
  'The sunken sanctum awakens — defend both bog rings!': 'Thánh đường chìm thức tỉnh — bảo vệ cả hai vòng đầm lầy!',
  'Region II Climax — Cleanse the Altar of the Bog!': 'Quyết Chiến Vùng II — Thanh tẩy Đàn Tế Đầm Lầy!',

  // Region 3
  'Hold the wind-scoured outpost against mountain raiders!': 'Giữ vững tiền đồn gió rét trước quân cướp vùng núi!',
  'Blizzard Vanguard crashes into Snowfall Outpost!': 'Đội tiên phong bão tuyết ập vào Tiền Đồn Tuyết Rơi!',
  'Watch the high ridge — swift foes may take the upper trail!': 'Coi chừng sống núi cao — địch tốc hành có thể đi đường trên!',
  'Phantom Wraiths glide past melee blockers — melt them with physical firepower!': 'Bóng Ma lướt xuyên lính chặn — hãy tiêu diệt bằng hỏa lực vật lý!',
  'Dread Necromancers raise reinforcements along the pass!': 'Tử Linh Pháp Sư triệu hồi viện binh ngay trên con đèo!',
  'Frostpeak Avalanche — Hold the Alpine Gate!': 'Tuyết Lở Đỉnh Băng — Giữ vững Cổng Núi Cao!',
  'Guarding both the glacier canyon and the upper ice shelf!': 'Phòng thủ đồng thời hẻm sông băng và thềm băng trên cao!',
  'Region III Climax — Reforge the Third Elder Seal at Glacier Bastion!': 'Quyết Chiến Vùng III — Tái rèn Ấn Thái Cổ Thứ Ba tại Thành Băng!',

  // Region 4
  'Warforge patrols emerge through the ash-choked gorge!': 'Đội tuần tra Lò Chiến Hỏa xuất hiện trong khe tro mịt mù!',
  'Basalt Avalanche — Ironclad Legion Storms the Gorge!': 'Bão Đá Bazan — Binh Đoàn Giáp Sắt càn quét khe núi!',
  'The caldera splits the horde around the central obsidian isle!': 'Lòng chảo chia đôi đạo quân quanh hòn đảo hắc diện trung tâm!',
  'Caldera Eruption — Survive the Volcanic Vanguard!': 'Lòng Chảo Phun Trào — Trụ vững trước đội tiên phong núi lửa!',
  'The Warforge Core roars to life — seal the central crucible!': 'Lõi Lò Chiến Hỏa gầm vang — phong tỏa lò luyện trung tâm!',
  'Region IV Climax — Kindle the Fourth Elder Seal & Collapse the Warforge!': 'Quyết Chiến Vùng IV — Thắp sáng Ấn Thứ Tư & Đánh sập Lò Chiến Hỏa!',

  // Region 5
  'The assault on the Outer Obsidian Ramparts begins!': 'Cuộc công kích vào Ngoại Thành Hắc Diện bắt đầu!',
  'Rampart Garrison Overdrive — Break into the Inner Citadel!': 'Tuyến Ngoại Thành quá tải — Tiến sâu vào Nội Thành!',
  'Three aisles converge inside the Hall of Shattered Runes!': 'Ba hành lang hội tụ giữa Đại Sảnh Cổ Ngữ Vỡ!',
  'The Throne Room Doors Unseal — Hold the Hall of Shattered Runes!': 'Cửa Phòng Ngai mở ấn — Giữ vững Đại Sảnh Cổ Ngữ Vỡ!',
  'The Siege of Obsidian Bastion begins!': 'Trận vây hãm Thành Trì Hắc Diện chính thức bắt đầu!',
  'Malakor’s Honor Guard advances — prepare your ultimate defenses!': 'Đội Cận Vệ của Malakor tiến quân — chuẩn bị phòng tuyến tối thượng!',
  'BOSS WAVE: Malakor the Siege Warlord marches upon the Bastion!': 'ĐỢT TRÙM: Malakor — Chiến Tướng Công Thành tiến đánh Thành Trì!',

  // Endless & Challenge Modes
  'Eternal Siege: Hold the Citadel as long as you can!': 'Vết Nứt Hư Không: Giữ vững Thành Trì lâu nhất có thể!',
  'HEROIC CHALLENGE: 6 relentless waves, 1 Bastion Life!': 'THỬ THÁCH ANH HÙNG: 6 đợt khốc liệt, 1 Máu Thành!',
  'HEROIC FINALE: Hold the line!': 'ĐỢT CUỐI ANH HÙNG: Giữ vững chiến tuyến!',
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
    triggerSummary: 'Kẻ địch bị Làm Chậm/Đóng Băng (Tháp Băng / Thánh Điện Băng) trúng đòn Pháo, Thần Tiễn hoặc Thương Băng',
    bonusDescription: '+45% sát thương cộng thêm và nổ mảnh băng diện rộng 75px.',
    placementTip:
      'Đặt Tháp Băng hoặc Thánh Điện Băng Giá ở đầu khúc cua cùng Pháo Đài, Xạ Thủ Thần Tiễn hoặc Thương Băng Xuyên Phá phủ chồng tầm để kích nổ +45% Phá Băng.',
  },
  superconduct: {
    name: 'Siêu Dẫn',
    title: 'Hồ Quang Độc Tố',
    triggerSummary: 'Kẻ địch trúng Độc hoặc Băng (Giả Kim Độc / Độc Tiễn / Tháp Băng) bị Tháp Sét hoặc Tesla phóng điện',
    bonusDescription: 'Phá 40% Giáp & Kháng Phép trong 4 giây.',
    placementTip:
      'Xây Giả Kim Độc hoặc Tháp Băng cạnh Tháp Sét tại điểm nghẽn trung tâm. Kẻ địch bị sét đánh mất 40% Giáp & Kháng Phép, tan chảy cả Khổng Lồ Lửa và Rồng Nhật Thực.',
  },
  inferno: {
    name: 'Địa Ngục Lửa',
    title: 'Bùng Nổ Dung Nham',
    triggerSummary: 'Kẻ địch đang Cháy trúng đòn Tháp Bí Thuật, Hỏa Kim Sư, Thánh Đường Mặt Trời, Sir Roland hoặc Ignis',
    bonusDescription: 'Kích nổ Sát Thương Chuẩn diện rộng 70px và lan lửa sang kẻ địch lân cận.',
    placementTip:
      'Thiêu đốt đám đông giáp nặng bằng Pháo Cối Địa Ngục, Hỏa Kim Sư hoặc Ignis, sau đó kích nổ bằng Thánh Đường Mặt Trời, Tháp Bí Thuật hoặc Sir Roland để gây Sát Thương Chuẩn.',
  },
  holy_rally: {
    name: 'Thánh Chiến',
    title: 'Thánh Quang Hộ Thể',
    triggerSummary: 'Thánh Kỵ Sĩ chiến đấu gần Sir Roland, Tháp Pháp Sư hoặc Thánh Đường Mặt Trời (trong 180px)',
    bonusDescription: 'Tăng +25% Giáp và gấp 2× tốc độ hồi máu cho Thánh Kỵ Sĩ.',
    placementTip:
      'Tập kết Thánh Kỵ Sĩ trong phạm vi 180px quanh Sir Roland, Tháp Pháp Sư hoặc Thánh Đường Mặt Trời để nhận +25% Giáp và hồi máu gấp đôi — chặn đứng cả Trùm Malakor.',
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
