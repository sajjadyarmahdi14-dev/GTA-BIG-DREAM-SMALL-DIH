export type VehicleKind = 'sedan' | 'sports' | 'suv' | 'pickup' | 'taxi' | 'truck';

export interface VehicleHandlingSpec {
  kind: VehicleKind;
  displayName: string;
  halfWidth: number;
  halfHeight: number;
  halfLength: number;
  wheelRadius: number;
  wheelBase: number;
  trackWidth: number;
  topSpeed: number;
  boostTopSpeed: number;
  reverseSpeed: number;
  acceleration: number;
  brakePower: number;
  coastDecel: number;
  maxSteerAngle: number;
  turnRate: number;
  lateralGrip: number;
  driftGrip: number;
  cameraDistance: number;
  cameraHeight: number;
  massFactor: number;
  collisionResilience: number;
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleHandlingSpec> = {
  sedan: {
    kind: 'sedan',
    displayName: 'Sunview Classic',
    halfWidth: 0.96,
    halfHeight: 0.72,
    halfLength: 2.22,
    wheelRadius: 0.34,
    wheelBase: 2.68,
    trackWidth: 1.72,
    topSpeed: 28,
    boostTopSpeed: 34,
    reverseSpeed: 11,
    acceleration: 15,
    brakePower: 34,
    coastDecel: 5.5,
    maxSteerAngle: 0.52,
    turnRate: 2.35,
    lateralGrip: 9.2,
    driftGrip: 2.6,
    cameraDistance: 6.4,
    cameraHeight: 1.85,
    massFactor: 1.0,
    collisionResilience: 1.0,
  },
  sports: {
    kind: 'sports',
    displayName: 'Veloce GT',
    halfWidth: 1.02,
    halfHeight: 0.62,
    halfLength: 2.2,
    wheelRadius: 0.33,
    wheelBase: 2.62,
    trackWidth: 1.82,
    topSpeed: 37,
    boostTopSpeed: 46,
    reverseSpeed: 13,
    acceleration: 22,
    brakePower: 40,
    coastDecel: 5.0,
    maxSteerAngle: 0.56,
    turnRate: 2.7,
    lateralGrip: 10.6,
    driftGrip: 2.8,
    cameraDistance: 6.2,
    cameraHeight: 1.7,
    massFactor: 0.9,
    collisionResilience: 0.86,
  },
  suv: {
    kind: 'suv',
    displayName: 'Mesa Cruiser',
    halfWidth: 1.05,
    halfHeight: 0.92,
    halfLength: 2.36,
    wheelRadius: 0.41,
    wheelBase: 2.82,
    trackWidth: 1.88,
    topSpeed: 24.5,
    boostTopSpeed: 30,
    reverseSpeed: 10,
    acceleration: 12.2,
    brakePower: 29,
    coastDecel: 6.0,
    maxSteerAngle: 0.46,
    turnRate: 1.95,
    lateralGrip: 8.2,
    driftGrip: 2.3,
    cameraDistance: 7.1,
    cameraHeight: 2.15,
    massFactor: 1.35,
    collisionResilience: 1.35,
  },
  pickup: {
    kind: 'pickup',
    displayName: 'Ranchero Hauler',
    halfWidth: 1.04,
    halfHeight: 0.86,
    halfLength: 2.52,
    wheelRadius: 0.39,
    wheelBase: 3.02,
    trackWidth: 1.86,
    topSpeed: 25.5,
    boostTopSpeed: 31.5,
    reverseSpeed: 10.5,
    acceleration: 13.0,
    brakePower: 31,
    coastDecel: 5.8,
    maxSteerAngle: 0.48,
    turnRate: 2.08,
    lateralGrip: 8.5,
    driftGrip: 2.45,
    cameraDistance: 7.2,
    cameraHeight: 2.05,
    massFactor: 1.28,
    collisionResilience: 1.28,
  },
  taxi: {
    kind: 'taxi',
    displayName: 'Metro Cab',
    halfWidth: 0.96,
    halfHeight: 0.72,
    halfLength: 2.22,
    wheelRadius: 0.34,
    wheelBase: 2.68,
    trackWidth: 1.72,
    topSpeed: 29.5,
    boostTopSpeed: 36,
    reverseSpeed: 11.5,
    acceleration: 16,
    brakePower: 35,
    coastDecel: 5.4,
    maxSteerAngle: 0.54,
    turnRate: 2.45,
    lateralGrip: 9.5,
    driftGrip: 2.65,
    cameraDistance: 6.4,
    cameraHeight: 1.85,
    massFactor: 1.02,
    collisionResilience: 1.02,
  },
  truck: {
    kind: 'truck',
    displayName: 'Southport Freight',
    halfWidth: 1.14,
    halfHeight: 1.32,
    halfLength: 3.15,
    wheelRadius: 0.44,
    wheelBase: 3.7,
    trackWidth: 2.02,
    topSpeed: 21.5,
    boostTopSpeed: 26,
    reverseSpeed: 8.5,
    acceleration: 9.8,
    brakePower: 26,
    coastDecel: 5.2,
    maxSteerAngle: 0.44,
    turnRate: 1.65,
    lateralGrip: 7.5,
    driftGrip: 2.1,
    cameraDistance: 8.6,
    cameraHeight: 2.65,
    massFactor: 2.15,
    collisionResilience: 1.9,
  },
};

export interface VehicleSpawnSpec {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
  isTraffic?: boolean;
  isPolice?: boolean;
  maxPassengers?: number;
}

export interface DrivingTelemetry {
  vehicleId: string;
  vehicleName: string;
  kind: VehicleKind;
  speedKmh: number;
  speedMs: number;
  forwardSpeed: number;
  isBraking: boolean;
  isReversing: boolean;
  isDrifting: boolean;
  boosting: boolean;
  boostFuel: number;
  gearLabel: string;
  healthPct: number;
  wrecked: boolean;
}
