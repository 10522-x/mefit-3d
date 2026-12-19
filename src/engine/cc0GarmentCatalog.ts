import { Gender } from '../types/body';
import { GarmentCategory } from '../types/garment';

export interface CC0GarmentPreset {
  id: string;
  name: string;
  description: string;
  gender: Gender;
  topAssetId: string;
  topCategory: 'tshirt' | 'sweatshirt';
  bottomAssetId: string;
  bottomCategory: 'trousers' | 'dress';
  defaultCategory: GarmentCategory;
  footwearId: string;
  thumbnail: string;
}

export interface CC0FootwearPreset {
  id: string;
  name: string;
  thumbnail: string;
}

export const CC0_GARMENT_PRESETS: CC0GarmentPreset[] = [
  {
    id: 'female-casual',
    name: '城市日常',
    description: '短袖上衣 · 直筒牛仔',
    gender: 'female',
    topAssetId: 'female_casual_top',
    topCategory: 'tshirt',
    bottomAssetId: 'female_casual_pants',
    bottomCategory: 'trousers',
    defaultCategory: 'tshirt',
    footwearId: 'shoes_sneaker',
    thumbnail: '/assets/cc0/presets/female-casual.png',
  },
  {
    id: 'female-sport',
    name: '轻训运动',
    description: '训练上衣 · 运动长裤',
    gender: 'female',
    topAssetId: 'female_sport_top',
    topCategory: 'tshirt',
    bottomAssetId: 'female_sport_pants',
    bottomCategory: 'trousers',
    defaultCategory: 'tshirt',
    footwearId: 'shoes_sneaker',
    thumbnail: '/assets/cc0/presets/female-sport.png',
  },
  {
    id: 'female-elegant',
    name: '通勤裙装',
    description: '细条纹衬衫 · 中长裙',
    gender: 'female',
    topAssetId: 'female_office_blouse',
    topCategory: 'sweatshirt',
    bottomAssetId: 'female_office_skirt',
    bottomCategory: 'dress',
    defaultCategory: 'dress',
    footwearId: 'shoes_city_boot',
    thumbnail: '/assets/cc0/presets/female-elegant.png',
  },
  {
    id: 'male-casual',
    name: '基础休闲',
    description: '短袖 T 恤 · 直筒牛仔',
    gender: 'male',
    topAssetId: 'male_casual_top',
    topCategory: 'tshirt',
    bottomAssetId: 'male_casual_pants',
    bottomCategory: 'trousers',
    defaultCategory: 'tshirt',
    footwearId: 'shoes_sneaker',
    thumbnail: '/assets/cc0/presets/male-casual.png',
  },
  {
    id: 'male-sweatshirt',
    name: '针织休闲',
    description: '长袖卫衣 · 牛仔长裤',
    gender: 'male',
    topAssetId: 'male_sweatshirt_top',
    topCategory: 'sweatshirt',
    bottomAssetId: 'male_sweatshirt_pants',
    bottomCategory: 'trousers',
    defaultCategory: 'sweatshirt',
    footwearId: 'shoes_sneaker',
    thumbnail: '/assets/cc0/presets/male-sweatshirt.png',
  },
  {
    id: 'male-jacket',
    name: '都市夹克',
    description: '保暖夹克 · 直筒牛仔',
    gender: 'male',
    topAssetId: 'male_jacket_top',
    topCategory: 'sweatshirt',
    bottomAssetId: 'male_jacket_pants',
    bottomCategory: 'trousers',
    defaultCategory: 'sweatshirt',
    footwearId: 'shoes_work_boot',
    thumbnail: '/assets/cc0/presets/male-jacket.png',
  },
  {
    id: 'male-formal',
    name: '商务正装',
    description: '西装外套 · 正装长裤',
    gender: 'male',
    topAssetId: 'male_suit_top',
    topCategory: 'sweatshirt',
    bottomAssetId: 'male_suit_pants',
    bottomCategory: 'trousers',
    defaultCategory: 'sweatshirt',
    footwearId: 'shoes_city_boot',
    thumbnail: '/assets/cc0/presets/male-formal.png',
  },
];

export const CC0_FOOTWEAR_PRESETS: CC0FootwearPreset[] = [
  {
    id: 'shoes_sneaker',
    name: '运动鞋',
    thumbnail: '/assets/cc0/presets/shoes-sneaker.png',
  },
  {
    id: 'shoes_city_boot',
    name: '短靴',
    thumbnail: '/assets/cc0/presets/shoes-city-boot.png',
  },
  {
    id: 'shoes_work_boot',
    name: '工装靴',
    thumbnail: '/assets/cc0/presets/shoes-work-boot.png',
  },
];

export function getCC0GarmentPresets(
  gender: Gender,
  category: GarmentCategory
): CC0GarmentPreset[] {
  return CC0_GARMENT_PRESETS.filter((preset) => {
    if (preset.gender !== gender) return false;
    if (category === 'trousers') return preset.bottomCategory === 'trousers';
    if (category === 'dress') return preset.bottomCategory === 'dress';
    return preset.topCategory === category;
  });
}

export function getDefaultCC0GarmentPreset(
  gender: Gender,
  category: GarmentCategory
): CC0GarmentPreset {
  const matching =
    getCC0GarmentPresets(gender, category)[0] ??
    CC0_GARMENT_PRESETS.find((preset) => preset.gender === gender);
  if (!matching) throw new Error(`No CC0 garment presets available for ${gender}`);
  return matching;
}
