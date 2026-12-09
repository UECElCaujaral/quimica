export type ElementCategory =
  | 'alkali-metal'
  | 'alkaline-earth'
  | 'transition-metal'
  | 'post-transition'
  | 'metalloid'
  | 'nonmetal'
  | 'halogen'
  | 'noble-gas'
  | 'lanthanide'
  | 'actinide';

export interface PeriodicElement {
  number: number;
  symbol: string;
  name: string;
  mass: number;
  group: number;
  period: number;
  gridRow: number;
  gridCol: number;
  category: ElementCategory;
  cpkHex: string;
  electronConfig: string;
  shells: number[];
  summary: string;
}

export type EnvironmentMood =
  | 'exothermic'
  | 'endothermic'
  | 'electrolysis'
  | 'acid_base'
  | 'crystal'
  | 'neutral';

export type ApparatusType =
  | 'burner'
  | 'beaker'
  | 'electrodes'
  | 'flask'
  | 'catalyst'
  | 'open_stage';

export interface AtomSpec {
  element: string;
  pos: [number, number, number];
  radius?: number;
  color?: string;
}

export interface BondSpec {
  from: number;
  to: number;
  order: 1 | 2 | 3;
  ionic?: boolean;
}

export interface MoleculeMotionSpec {
  type: 'approach' | 'recede' | 'orbit' | 'vibrate' | 'rise' | 'static';
  startPos: [number, number, number];
  endPos: [number, number, number];
  speed: number;
}

export interface MoleculeSpec {
  id: string;
  name: string;
  formula: string;
  role: 'reactant' | 'product' | 'catalyst' | 'structure';
  stage: 'before' | 'after' | 'always';
  atoms: AtomSpec[];
  bonds: BondSpec[];
  motion: MoleculeMotionSpec;
}

export interface ParticleEffectSpec {
  type: 'sparks' | 'bubbles' | 'electrons' | 'heat' | 'vapor' | 'none';
  color: string;
  count: number;
  origin: [number, number, number];
  spread: number;
}

export interface TimelinePhase {
  id: string;
  label: string;
  description: string;
  startProgress: number;
  endProgress: number;
}

export interface ChemistryScenario {
  id: string;
  title: string;
  equation: string;
  category: string;
  summary: string;
  narrationScript: string;
  audioFile?: string;
  environmentMood: EnvironmentMood;
  apparatus: ApparatusType;
  liquidColor?: string;
  flameColor?: string;
  highlightedElements: string[];
  phases: TimelinePhase[];
  molecules: MoleculeSpec[];
  particles: ParticleEffectSpec;
}

export type PerformanceMode = 'low' | 'balanced';

export interface ServerCapabilities {
  hasGroq: boolean;
  groqKeyCount?: number;
  hasElevenLabs: boolean;
  elevenLabsKeyCount?: number;
  hasGemini: boolean;
}

export type PrologueSubjectType =
  | 'fusion_star'
  | 'bohr_atom'
  | 'periodic_wall'
  | 'planet_molecules'
  | 'reaction_burst';

export interface PrologueAct {
  id: string;
  tStart: number;
  tEnd: number;
  subjectType: PrologueSubjectType;
  skyTop: string;
  skyBottom: string;
  accentColor: string;
  glowColor: string;
  cameraPos: [number, number, number];
  highlightedCategory:
    | 'all'
    | 'alkali-metal'
    | 'transition-metal'
    | 'nonmetal'
    | 'noble-gas';
  ringCount: number;
  cometCount: number;
  spinSpeed: number;
  particleCount: number;
}

export interface PrologueChoreography {
  narrationScript: string;
  acts: PrologueAct[];
}

