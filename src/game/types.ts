export type TimePreset = 'morning' | 'golden' | 'twilight';

export type AnimalForm = 'butterfly' | 'snake' | 'frog';

export type FlightMode = 'fly' | 'glide' | 'perch' | 'slither' | 'hop' | 'down';

export interface ClearingInfo {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  discovered: boolean;
}

export interface ScreenMarker {
  visible: boolean;
  x: number;
  y: number;
  label: string;
  distanceMeters: number;
}

export interface GameSnapshot {
  animal: AnimalForm;
  speed: number;
  energy: number;
  wingHealth: number;
  flutterReady: boolean;
  dashCooldown: number;
  nectar: number;
  totalNectar: number;
  snakeScore: number;
  frogScore: number;
  waterBreath: number;
  inWater: boolean;
  isClimbingTree: boolean;
  focusedTargetName: string | null;
  clearingsFound: number;
  totalClearings: number;
  currentObjective: string;
  mode: FlightMode;
  canPerch: boolean;
  headingRad: number;
  timePreset: TimePreset;
  frogAlert: boolean;
  marker: ScreenMarker;
  toastMessage: string | null;
  allClearingsDone: boolean;
  pointerLocked: boolean;
  mouseAimActive: boolean;
}
