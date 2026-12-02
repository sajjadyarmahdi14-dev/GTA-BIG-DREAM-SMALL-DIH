import type { DistrictKind, TimePhase } from '../core/Types.ts';
import type {
  AgeAppearance,
  BodyBuild,
  BottomStyle,
  FaceShape,
  FacialHairStyle,
  GlassesStyle,
  HairStyle,
  HatStyle,
  IrisTone,
  NPCAppearanceConfig,
  NPCPersonality,
  NoseShape,
  ShoeStyle,
  SpecialCharacterId,
  TopStyle,
} from './NPCTypes.ts';

export const SKIN_TONE_POOL = [
  0xe4b292,
  0xd69b74,
  0xc68960,
  0xb2734d,
  0x945c3c,
  0x76472e,
  0xebc3a6,
];

const HAIR_COLOR_POOL = [0x181414, 0x2a1d17, 0x4b3120, 0x765232, 0x9c7946, 0x111216, 0x62656d];

export const SPECIAL_APPEARANCES: Record<SpecialCharacterId, NPCAppearanceConfig> = {
  amir: {
    id: 'special-amir',
    name: 'Amir',
    specialId: 'amir',
    role: 'special',
    personality: 'street',
    heightScale: 1.04,
    bulkScale: 1.02,
    shoulderScale: 1.07,
    bodyBuild: 'athletic',
    faceShape: 'angular',
    noseShape: 'sharp',
    facialHair: 'goatee',
    ageAppearance: 'adult',
    irisTone: 'hazel',
    hairStyle: 'pompadour',
    hatStyle: 'none',
    topStyle: 'jacket_open',
    bottomStyle: 'jeans',
    shoeStyle: 'high_tops',
    glassesStyle: 'none',
    skinColor: 0xc58d67,
    hairColor: 0x161414,
    shirtColor: 0x353842,
    jacketColor: 0x20252f,
    pantsColor: 0x213044,
    shoeColor: 0xe6e4de,
    accentColor: 0xd49b35,
    beltColor: 0x1f1916,
    hasCigarette: true,
    hasChain: true,
    hasWatch: true,
    patternedShirt: 'graphic',
  },
  mersad: {
    id: 'special-mersad',
    name: 'Mersad',
    specialId: 'mersad',
    role: 'special',
    personality: 'party',
    heightScale: 0.99,
    bulkScale: 0.94,
    shoulderScale: 0.96,
    bodyBuild: 'slim',
    faceShape: 'oval',
    noseShape: 'button',
    facialHair: 'stubble',
    ageAppearance: 'young',
    irisTone: 'amber',
    hairStyle: 'spiky_club',
    hatStyle: 'none',
    topStyle: 'party_shirt',
    bottomStyle: 'trousers',
    shoeStyle: 'high_tops',
    glassesStyle: 'rave_shades',
    skinColor: 0xd29b76,
    hairColor: 0x241726,
    shirtColor: 0x732094,
    jacketColor: 0xf42a8e,
    pantsColor: 0x161820,
    shoeColor: 0xf6f7fb,
    accentColor: 0x14d6ff,
    beltColor: 0x121318,
    hasShades: true,
    shadesColor: 0x14d6ff,
    hasChain: true,
    hasWatch: true,
    patternedShirt: 'party',
  },
  sajjad: {
    id: 'special-sajjad',
    name: 'Sajjad',
    specialId: 'sajjad',
    role: 'special',
    personality: 'gym',
    heightScale: 1.09,
    bulkScale: 1.24,
    shoulderScale: 1.4,
    bodyBuild: 'muscular',
    faceShape: 'square',
    noseShape: 'broad',
    facialHair: 'stubble',
    ageAppearance: 'adult',
    irisTone: 'dark_brown',
    hairStyle: 'slick_undercut',
    hatStyle: 'none',
    topStyle: 'shirtless',
    bottomStyle: 'shorts',
    shoeStyle: 'high_tops',
    glassesStyle: 'none',
    skinColor: 0xc07d55,
    hairColor: 0x141212,
    shirtColor: 0xc07d55,
    pantsColor: 0x1e212a,
    shoeColor: 0x1b1d24,
    accentColor: 0xd93829,
    beltColor: 0xe6b437,
    shirtless: true,
    hasChain: true,
    hasWatch: false,
  },
};

interface OutfitPreset {
  topStyle: TopStyle;
  bottomStyle: BottomStyle;
  shoeStyle: ShoeStyle;
  shirtColors: number[];
  jacketColors?: number[];
  pantsColors: number[];
  shoeColors: number[];
  accentColors: number[];
  tieColors?: number[];
  builds: BodyBuild[];
  hairs: HairStyle[];
  hats: HatStyle[];
  glasses: GlassesStyle[];
  facialHairs: FacialHairStyle[];
  ages: AgeAppearance[];
  hasChainProb?: number;
  headphoneProb?: number;
  patterned?: 'graphic' | 'party';
}

const DISTRICT_WARDROBES: Record<DistrictKind, OutfitPreset[]> = {
  downtown: [
    {
      topStyle: 'dress_shirt',
      bottomStyle: 'trousers',
      shoeStyle: 'dress_shoes',
      shirtColors: [0xe6e8ed, 0xcbd8eb, 0x3b4d68, 0xded9cf],
      pantsColors: [0x1c222d, 0x2c303a, 0x352e2b, 0x182132],
      shoeColors: [0x1e1a18, 0x3c281c, 0x16171c],
      accentColors: [0x8b2828, 0x264b75, 0x353b45],
      tieColors: [0x8f242c, 0x24487a, 0x2d5e48, 0x454a56],
      builds: ['average', 'slim', 'athletic', 'heavyset'],
      hairs: ['side_part', 'slick_undercut', 'bob_cut', 'top_bun', 'receding_mature'],
      hats: ['none', 'none', 'fedora'],
      glasses: ['none', 'reading', 'aviators'],
      facialHairs: ['none', 'stubble', 'moustache', 'goatee'],
      ages: ['adult', 'mature'],
    },
    {
      topStyle: 'jacket_open',
      bottomStyle: 'trousers',
      shoeStyle: 'dress_shoes',
      shirtColors: [0xedeae2, 0x262b34, 0xd4dbe6],
      jacketColors: [0x242a34, 0x3f332c, 0x1f3147, 0x494d57],
      pantsColors: [0x1b1f27, 0x2b323e, 0x383430],
      shoeColors: [0x241d19, 0x17181d],
      accentColors: [0x4c586b, 0x736355],
      builds: ['average', 'athletic', 'slim'],
      hairs: ['side_part', 'pompadour', 'bob_cut', 'high_ponytail'],
      hats: ['none'],
      glasses: ['none', 'shades', 'reading'],
      facialHairs: ['none', 'stubble', 'full_beard'],
      ages: ['young', 'adult', 'mature'],
    },
  ],
  commercial: [
    {
      topStyle: 'hoodie',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
      shirtColors: [0x3d689c, 0xc75442, 0x3f7a54, 0x575d6a, 0xd49b35],
      pantsColors: [0x243142, 0x1f2126, 0x34465e],
      shoeColors: [0xe8e5de, 0x22252c, 0x345580],
      accentColors: [0xeae7df, 0xd9a73e, 0xc4483a],
      builds: ['average', 'slim', 'athletic'],
      hairs: ['fade_short', 'curly_afro', 'high_ponytail', 'long_wavy', 'dreads_short'],
      hats: ['none', 'cap_forward', 'beanie'],
      glasses: ['none', 'shades'],
      facialHairs: ['none', 'stubble', 'goatee'],
      ages: ['young', 'adult'],
      headphoneProb: 0.28,
    },
    {
      topStyle: 'jacket_open',
      bottomStyle: 'jeans',
      shoeStyle: 'high_tops',
      shirtColors: [0xe8e2d6, 0x2a2f3a, 0xb8483c],
      jacketColors: [0x2b3d54, 0x6b3a2e, 0x365240, 0x262930],
      pantsColors: [0x243040, 0x1e2026, 0x453d34],
      shoeColors: [0xe8e4db, 0x80372b, 0x252830],
      accentColors: [0xd99f3b, 0xe4dfd5],
      builds: ['average', 'athletic', 'heavyset'],
      hairs: ['side_part', 'bob_cut', 'buzzcut', 'top_bun'],
      hats: ['none', 'cap_backward'],
      glasses: ['none', 'reading', 'aviators'],
      facialHairs: ['none', 'stubble', 'full_beard'],
      ages: ['adult', 'mature'],
      patterned: 'graphic',
    },
  ],
  nightlife: [
    {
      topStyle: 'party_shirt',
      bottomStyle: 'trousers',
      shoeStyle: 'high_tops',
      shirtColors: [0x6f2894, 0x22699c, 0xa82e68, 0x232630],
      jacketColors: [0xd62484, 0x197ea3, 0x1f222d, 0x8a28b8],
      pantsColors: [0x15171f, 0x202330, 0x2b2434],
      shoeColors: [0xf2f3f8, 0x191b22, 0xd83276],
      accentColors: [0x14d6ff, 0xff40a8, 0xf2c849],
      builds: ['slim', 'athletic', 'average'],
      hairs: ['spiky_club', 'pompadour', 'bob_cut', 'long_wavy', 'fade_short'],
      hats: ['none', 'fedora'],
      glasses: ['none', 'rave_shades', 'aviators'],
      facialHairs: ['none', 'stubble', 'goatee'],
      ages: ['young', 'adult'],
      hasChainProb: 0.48,
      patterned: 'party',
    },
    {
      topStyle: 'letterman',
      bottomStyle: 'jeans',
      shoeStyle: 'high_tops',
      shirtColors: [0x782436, 0x243b73, 0x2a5743, 0x24262e],
      pantsColors: [0x1b1e26, 0x243248],
      shoeColors: [0xedeae2, 0x1e2128],
      accentColors: [0xf0e9d8, 0xe6a832, 0x3ac2e8],
      builds: ['athletic', 'slim', 'average'],
      hairs: ['fade_short', 'curly_afro', 'high_ponytail', 'dreads_short'],
      hats: ['none', 'cap_backward'],
      glasses: ['none', 'shades'],
      facialHairs: ['none', 'stubble'],
      ages: ['young'],
      hasChainProb: 0.35,
    },
  ],
  industrial: [
    {
      topStyle: 'work_vest',
      bottomStyle: 'cargos',
      shoeStyle: 'boots',
      shirtColors: [0x333c4a, 0x29323a, 0x4b4740, 0x2b465c],
      jacketColors: [0xe07b18, 0xc7a81a, 0xd46218],
      pantsColors: [0x2f343d, 0x453d32, 0x262e3a],
      shoeColors: [0x3d2a1d, 0x1b1d21],
      accentColors: [0xdde655, 0x2b3038],
      builds: ['muscular', 'heavyset', 'average', 'athletic'],
      hairs: ['buzzcut', 'receding_mature', 'fade_short', 'bald'],
      hats: ['cap_forward', 'beanie', 'none'],
      glasses: ['none', 'shades'],
      facialHairs: ['moustache', 'full_beard', 'stubble', 'goatee'],
      ages: ['adult', 'mature'],
    },
    {
      topStyle: 'hoodie',
      bottomStyle: 'cargos',
      shoeStyle: 'boots',
      shirtColors: [0x3a404a, 0x4f4338, 0x2d4039, 0x262930],
      pantsColors: [0x2d323b, 0x3b352c],
      shoeColors: [0x332419, 0x1c1e24],
      accentColors: [0xc97b28, 0x626b78],
      builds: ['heavyset', 'average', 'muscular'],
      hairs: ['buzzcut', 'side_part', 'dreads_short', 'receding_mature'],
      hats: ['beanie', 'cap_forward', 'none'],
      glasses: ['none'],
      facialHairs: ['full_beard', 'stubble', 'moustache'],
      ages: ['adult', 'mature'],
    },
  ],
  park: [
    {
      topStyle: 'tank_top',
      bottomStyle: 'shorts',
      shoeStyle: 'sneakers',
      shirtColors: [0x346fa8, 0xd65b45, 0xe8e4db, 0x3b8059, 0x242830],
      pantsColors: [0x1f242d, 0x303c4d, 0x46484f],
      shoeColors: [0xf2f0eb, 0x2e5b88, 0xc94238],
      accentColors: [0xf0e9dc, 0x4cc491, 0xe89a35],
      builds: ['athletic', 'slim', 'muscular', 'average'],
      hairs: ['high_ponytail', 'fade_short', 'buzzcut', 'curly_afro', 'top_bun'],
      hats: ['none', 'cap_forward', 'cap_backward'],
      glasses: ['none', 'aviators'],
      facialHairs: ['none', 'stubble'],
      ages: ['young', 'adult'],
      headphoneProb: 0.38,
    },
    {
      topStyle: 'tshirt',
      bottomStyle: 'track_pants',
      shoeStyle: 'sneakers',
      shirtColors: [0xe6e1d6, 0x4270a3, 0xc75442, 0x467a57, 0x6f4b91],
      pantsColors: [0x1e222b, 0x2a3647, 0x3c414d],
      shoeColors: [0xebe8e1, 0x22252c],
      accentColors: [0xeae7df, 0xd94b3b, 0x45a3d4],
      builds: ['average', 'slim', 'athletic'],
      hairs: ['bob_cut', 'long_wavy', 'side_part', 'dreads_short', 'curly_afro'],
      hats: ['none', 'cap_forward'],
      glasses: ['none', 'shades', 'reading'],
      facialHairs: ['none', 'stubble', 'goatee'],
      ages: ['young', 'adult', 'mature'],
    },
  ],
  residential: [
    {
      topStyle: 'tshirt',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
      shirtColors: [0x4c739c, 0xc45e49, 0xe3dcd0, 0x4b7d5d, 0xd19c3d, 0x6b4e8c],
      pantsColors: [0x263447, 0x202329, 0x4a4239],
      shoeColors: [0xe8e5de, 0x252830, 0x66402e],
      accentColors: [0xd9d4ca, 0x3b5878],
      builds: ['average', 'slim', 'heavyset', 'athletic'],
      hairs: ['bob_cut', 'side_part', 'curly_afro', 'long_wavy', 'fade_short', 'receding_mature'],
      hats: ['none', 'cap_forward', 'beanie'],
      glasses: ['none', 'reading'],
      facialHairs: ['none', 'stubble', 'full_beard'],
      ages: ['young', 'adult', 'mature'],
    },
    {
      topStyle: 'hoodie',
      bottomStyle: 'shorts',
      shoeStyle: 'sneakers',
      shirtColors: [0x3c526e, 0x733a38, 0x3b5946, 0x454954],
      pantsColors: [0x272c36, 0x474139, 0x2d3c4d],
      shoeColors: [0xedeae2, 0x23262e],
      accentColors: [0xe4dfd5, 0xc46049],
      builds: ['slim', 'average', 'athletic'],
      hairs: ['high_ponytail', 'top_bun', 'fade_short', 'dreads_short'],
      hats: ['none', 'beanie'],
      glasses: ['none'],
      facialHairs: ['none', 'stubble'],
      ages: ['young', 'adult'],
      headphoneProb: 0.25,
    },
  ],
  suburbs: [
    {
      topStyle: 'tshirt',
      bottomStyle: 'shorts',
      shoeStyle: 'sneakers',
      shirtColors: [0xe8e2d6, 0x4679a6, 0xd4963f, 0x4c8260, 0xb85244],
      pantsColors: [0x544b3e, 0x2b3a4d, 0x333742],
      shoeColors: [0xebe8e0, 0x5c3c28],
      accentColors: [0xe4dfd6, 0x3d6896],
      builds: ['average', 'heavyset', 'slim', 'athletic'],
      hairs: ['side_part', 'bob_cut', 'receding_mature', 'high_ponytail', 'long_wavy'],
      hats: ['none', 'cap_forward', 'fedora'],
      glasses: ['none', 'reading', 'aviators'],
      facialHairs: ['none', 'moustache', 'stubble', 'full_beard'],
      ages: ['adult', 'mature'],
    },
    {
      topStyle: 'letterman',
      bottomStyle: 'jeans',
      shoeStyle: 'sneakers',
      shirtColors: [0x2b4b73, 0x7a3030, 0x346148],
      pantsColors: [0x253345, 0x1f2229],
      shoeColors: [0xece9e2, 0x23262e],
      accentColors: [0xebe4d4, 0xd69a38],
      builds: ['athletic', 'average', 'slim'],
      hairs: ['pompadour', 'fade_short', 'curly_afro', 'bob_cut'],
      hats: ['none', 'cap_backward'],
      glasses: ['none', 'shades'],
      facialHairs: ['none', 'stubble'],
      ages: ['young', 'adult'],
    },
  ],
};

function pick<T>(arr: readonly T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

export function createDistrictPedestrianAppearance(
  id: string,
  name: string,
  district: DistrictKind,
  personality: NPCPersonality,
  seed: number,
  timePhase: TimePhase = 'DAY',
): NPCAppearanceConfig {
  const presets = DISTRICT_WARDROBES[district];
  const preset = pick(presets, seed);

  const build = pick(preset.builds, seed * 3 + 1);
  const age = pick(preset.ages, seed * 5 + 2);
  let hairStyle = pick(preset.hairs, seed * 7 + 3);
  const hatStyle = pick(preset.hats, seed * 11 + 4);
  if (hatStyle !== 'none' && (hairStyle === 'spiky_club' || hairStyle === 'pompadour' || hairStyle === 'top_bun')) {
    hairStyle = 'fade_short';
  }

  // Long female-coded hairstyles won't sprout full beards unless styled intentionally
  const bareJawHair =
    hairStyle === 'bob_cut' || hairStyle === 'high_ponytail' || hairStyle === 'top_bun' || hairStyle === 'long_wavy';

  const facialHair: FacialHairStyle = bareJawHair ? 'none' : pick(preset.facialHairs, seed * 13 + 5);
  let glassesStyle = pick(preset.glasses, seed * 17 + 6);
  if (timePhase === 'NIGHT' && district !== 'nightlife' && glassesStyle === 'shades') {
    glassesStyle = 'none';
  }

  const skinColor = pick(SKIN_TONE_POOL, seed * 19 + 7);
  const hairColor = age === 'mature' && seed % 3 === 0 ? 0x5c5f66 : pick(HAIR_COLOR_POOL, seed * 23 + 11);
  const shirtColor = pick(preset.shirtColors, seed * 29 + 3);
  const jacketColor = preset.jacketColors ? pick(preset.jacketColors, seed * 31 + 5) : undefined;
  const pantsColor = pick(preset.pantsColors, seed * 37 + 9);
  const shoeColor = pick(preset.shoeColors, seed * 41 + 2);
  const accentColor = pick(preset.accentColors, seed * 43 + 4);
  const tieColor = preset.tieColors ? pick(preset.tieColors, seed * 47 + 1) : undefined;

  const faceShapes: FaceShape[] =
    build === 'heavyset'
      ? ['heavy', 'round']
      : build === 'muscular'
        ? ['square', 'angular']
        : ['oval', 'round', 'angular', 'square'];
  const noses: NoseShape[] = ['straight', 'broad', 'sharp', 'button'];
  const irises: IrisTone[] = ['dark_brown', 'hazel', 'amber', 'slate_blue', 'emerald'];

  const heightScale =
    build === 'slim'
      ? 0.94 + ((seed % 4) * 0.025)
      : build === 'muscular'
        ? 1.0 + ((seed % 4) * 0.022)
        : 0.95 + ((seed % 5) * 0.022);

  const hasChain = preset.hasChainProb ? ((seed * 13) % 100) / 100 < preset.hasChainProb : false;
  const hasHeadphones = preset.headphoneProb && hatStyle === 'none' ? ((seed * 19) % 100) / 100 < preset.headphoneProb : false;

  return {
    id,
    name,
    role: 'pedestrian',
    personality,
    heightScale,
    bulkScale: 1.0,
    shoulderScale: 1.0,
    bodyBuild: build,
    faceShape: pick(faceShapes, seed * 53),
    noseShape: pick(noses, seed * 59),
    facialHair,
    ageAppearance: age,
    irisTone: pick(irises, seed * 61),
    hairStyle,
    hatStyle,
    topStyle: preset.topStyle,
    bottomStyle: preset.bottomStyle,
    shoeStyle: preset.shoeStyle,
    glassesStyle,
    skinColor,
    hairColor,
    shirtColor,
    jacketColor,
    pantsColor,
    shoeColor,
    accentColor,
    beltColor: 0x201915,
    tieColor,
    hatColor: jacketColor ?? accentColor,
    headphoneColor: hasHeadphones ? accentColor : undefined,
    hasWatch: district === 'downtown' || seed % 3 === 0,
    hasShades: glassesStyle !== 'none' && glassesStyle !== 'reading',
    shadesColor: glassesStyle === 'rave_shades' ? accentColor : 0x161a20,
    hasChain,
    patternedShirt: preset.patterned,
  };
}

export function createPoliceAppearance(id: string, name: string, seq: number): NPCAppearanceConfig {
  const builds: BodyBuild[] = ['athletic', 'muscular', 'average'];
  const facialHairs: FacialHairStyle[] = ['moustache', 'stubble', 'none', 'goatee'];
  const glasses: GlassesStyle[] = seq % 2 === 0 ? ['aviators'] : ['none'];
  return {
    id,
    name,
    role: 'police',
    personality: 'cop',
    heightScale: 1.02 + (seq % 3) * 0.02,
    bulkScale: 1.06,
    shoulderScale: 1.08,
    bodyBuild: pick(builds, seq),
    faceShape: seq % 2 === 0 ? 'square' : 'angular',
    noseShape: seq % 2 === 0 ? 'broad' : 'straight',
    facialHair: pick(facialHairs, seq),
    ageAppearance: seq % 3 === 0 ? 'mature' : 'adult',
    irisTone: 'dark_brown',
    hairStyle: 'buzzcut',
    hatStyle: 'police_cap',
    topStyle: 'police_uniform',
    bottomStyle: 'trousers',
    shoeStyle: 'boots',
    glassesStyle: glasses[0],
    skinColor: pick(SKIN_TONE_POOL, seq),
    hairColor: 0x18181b,
    shirtColor: 0x1e3554,
    pantsColor: 0x182538,
    shoeColor: 0x141518,
    accentColor: 0x2b4973,
    beltColor: 0x111318,
    patternedShirt: 'police',
    badgeColor: 0xf2c144,
    hasShades: glasses[0] !== 'none',
    shadesColor: 0x141820,
    hasWatch: true,
  };
}
