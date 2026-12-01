export const CATEGORIES = [
  'herb',
  'vegetable',
  'fruit',
  'flowering',
  'native',
  'shrub',
  'groundcover',
  'shade',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const FORMS = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const;
export type Form = (typeof FORMS)[number];
export const TAGS = [
  'fragrant',
  'flowering',
  'fruiting',
  'edible',
  'bee_friendly',
  'bird_friendly',
  'native',
  'low_maintenance',
  'strong_scent',
  'style_tropical_resort',
  'style_coastal',
  'style_mediterranean_herb',
  'style_japanese_calm',
  'style_cottage',
  'style_modern_native',
  'bright_flowers',
] as const;
export type Tag = (typeof TAGS)[number];
export const SUN_CLASSES = ['full', 'part', 'shade'] as const;
export type SunClass = (typeof SUN_CLASSES)[number];
export const WATER_NEEDS = ['low', 'medium', 'high'] as const;
export type WaterNeed = (typeof WATER_NEEDS)[number];

export const PET_STATUSES = ['toxic', 'non_toxic', 'not_listed'] as const;
export type PetStatus = (typeof PET_STATUSES)[number];
export interface ToxicToPets {
  status: PetStatus;
  note: string;
  checkedAgainst: 'ASPCA';
  checkedOn: string; // YYYY-MM-DD
}

export interface Plant {
  id: string;
  commonName: string;
  botanicalName: string;
  category: Category;
  form: Form;
  sun: SunClass;
  matureSpread: number; // metres
  matureHeight: number; // metres
  water: WaterNeed;
  edible: boolean;
  toxicToPets: ToxicToPets;
  possumFavourite: boolean;
  brisbaneNotes: string;
  sources: string[]; // https URLs
  verified: boolean;
  tags: Tag[];
  flowerColour?: string;
}

export interface PlantSearchQuery {
  sun?: SunClass;
  category?: Category;
  tags?: Tag[];
  petSafe?: boolean;
  edible?: boolean;
  native?: boolean;
  lowWater?: boolean;
  maxSpread?: number;
}

export interface PlantCatalogue {
  getPlant(id: string): Plant | undefined;
  searchPlants(query: PlantSearchQuery): Plant[];
}
