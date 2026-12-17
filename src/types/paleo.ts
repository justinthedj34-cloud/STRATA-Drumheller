export type EraId =
  | 'drumheller_park'
  | 'horseshoe_canyon'
  | 'morrison_jurassic'
  | 'bearpaw_sea';

export type RigTemplate =
  | 'theropod'
  | 'sauropod'
  | 'ceratopsian'
  | 'ornithopod'
  | 'thyreophoran'
  | 'pterosaur'
  | 'marine_reptile'
  | 'marine_invertebrate';

export type HabitatType = 'terrestrial' | 'aquatic' | 'aerial';

export type DietType = 'herbivore' | 'carnivore' | 'piscivore' | 'omnivore' | 'filter_feeder';

export type CreatureAnimState =
  | 'idle_breathe'
  | 'walk'
  | 'trot_run'
  | 'graze_drink'
  | 'alert_look'
  | 'threat_display'
  | 'vocalize_roar'
  | 'sleep_rest'
  | 'swim'
  | 'soar';

export type CreatureAIState =
  | 'idle'
  | 'graze'
  | 'patrol'
  | 'herd'
  | 'flee'
  | 'stalk'
  | 'threat_display'
  | 'vocalize'
  | 'sleep';

export interface SpeciesColorPalette {
  primary: string;
  secondary: string;
  belly: string;
  accent: string;
  beakOrHorn: string;
  eye: string;
  pattern: 'spotted' | 'striped' | 'mottled' | 'countershaded' | 'banded' | 'iridescent';
}

export interface AnatomicalFeatures {
  frillStyle?: 'heart_fenestrated' | 'spiked_corona' | 'solid_shield' | 'none';
  hornStyle?: 'chasmosaur' | 'triceratops' | 'nasal_spike' | 'boss' | 'none';
  crestStyle?: 'tube_back' | 'helmet' | 'hatchet' | 'head_ridge' | 'pterosaur_crest' | 'none';
  dorsalStyle?: 'tall_ridge' | 'plates' | 'sail' | 'quills' | 'osteoderms' | 'none';
  tailWeapon?: 'club' | 'thagomizer' | 'whip' | 'fin' | 'telson' | 'none';
  forelimbStyle?: 'thumb_spike' | 'hoofed' | 'clawed' | 'raptor_feathered' | 'flippers' | 'wings' | 'tentacles' | 'flaps';
  invertebrateSubType?: 'anomalocaris' | 'trilobite' | 'orthoceras' | 'ammonite' | 'eurypterid';
  marineSubType?: 'mosasaur' | 'plesiosaur' | 'placoderm' | 'turtle';
}

export interface SpeciesEntry {
  id: string;
  genus: string;
  speciesName: string;
  commonName: string;
  clade: string;
  rigTemplate: RigTemplate;
  era: EraId;
  periodLabel: string;
  formation: string;
  ageMa: string;
  habitat: HabitatType;
  diet: DietType;
  lengthMeters: number;
  weightKg: number;
  speedMps: number;
  temperament: 'docile' | 'skittish' | 'territorial' | 'predator';
  palette: SpeciesColorPalette;
  features: AnatomicalFeatures;
  paleobiologyNotes: string;
  fossilDiscoverySite: string;
  isFossilBonus?: boolean;
  isPbdbDiscovered?: boolean;
  isCustomBbmodel?: boolean;
  bbmodelJson?: string;
}

export interface EraConfig {
  id: EraId;
  name: string;
  subtitle: string;
  period: string;
  ageMa: string;
  formation: string;
  description: string;
  waterLevel: number;
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  hemiSkyColor: string;
  hemiGroundColor: string;
  terrainPalette: {
    sedimentLow: string;
    sedimentMid: string;
    sedimentHigh: string;
    ironstoneBand: string;
    grassOrMoss: string;
    riverbed: string;
  };
  waterColor: string;
  portalPosition: [number, number];
  accentHex: string;
}

export interface UpgradeItem {
  id: 'scout_boots' | 'long_scanner' | 'acoustic_lure' | 'drone_cam';
  name: string;
  description: string;
  costXp: number;
  hotkey?: string;
  effectLabel: string;
}

export interface PlayerUpgrades {
  scout_boots: boolean;
  long_scanner: boolean;
  acoustic_lure: boolean;
  drone_cam: boolean;
}

export interface ActiveCreatureSummary {
  uid: string;
  speciesId: string;
  genus: string;
  commonName: string;
  distance: number;
  bearingDeg: number; // relative to player look direction
  habitat: HabitatType;
  aiState: CreatureAIState;
  scanned: boolean;
}

export interface ScannerTargetState {
  uid: string;
  species: SpeciesEntry;
  distance: number;
  progress: number; // 0..1
  alreadyScanned: boolean;
  screenX: number; // 0..1
  screenY: number; // 0..1
}

export interface NearbyPrompt {
  type: 'fossil' | 'portal' | 'crash_beacon';
  label: string;
  sublabel: string;
  distance: number;
  id: string;
  targetEra?: EraId;
}

export interface CustomAudioSlot {
  key: string; // e.g. 'ambience:drumheller_park' | 'species:chasmosaurus_belli:roar'
  label: string;
  fileName: string;
  objectUrl: string;
}

export interface GameProgressState {
  xp: number;
  scannedIds: string[];
  excavatedFossilIds: string[];
  discoveredPbdbSpecies: SpeciesEntry[];
  upgrades: PlayerUpgrades;
  inspectedCrashBeacon: boolean;
  usedStrataPortal: boolean;
}
