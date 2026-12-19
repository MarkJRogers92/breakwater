// Vehicle specification. All values SI: metres, kilograms, newtons, radians, seconds.

export interface CarSpec {
  name: string;
  /** Mass, kg. */
  mass: number;
  /** Yaw moment of inertia about the vertical axis, kg m^2. */
  yawInertia: number;
  /** Distance from centre of gravity to the front axle, m. */
  cgToFront: number;
  /** Distance from centre of gravity to the rear axle, m. */
  cgToRear: number;
  /** Height of the centre of gravity (load transfer lever arm), m. */
  cgHeight: number;
  /** Track width between left/right wheels (lateral load transfer lever arm), m. */
  trackWidth: number;
  /** Collision half-width (also the radius of the two collision circles), m. */
  halfWidth: number;
  /** Collision half-length, m. */
  halfLength: number;
  /** Peak drive force at zero speed, N. */
  maxEngineForce: number;
  /** Peak braking force, N. */
  maxBrakeForce: number;
  /** Reverse drive force, N. */
  maxReverseForce: number;
  /** Reverse speed cap, m/s. */
  maxReverseSpeed: number;
  /** Speed at which forward drive force tapers to zero, m/s. */
  maxSpeed: number;
  /** Aerodynamic drag coefficient, N / (m/s)^2. */
  dragCoeff: number;
  /** Rolling resistance, N / (m/s). */
  rollingResist: number;
  /** Peak tyre-road friction coefficient mu. */
  tireGrip: number;
  /** Magic-formula stiffness B (how quickly force builds with slip angle). */
  tireStiffness: number;
  /** Magic-formula shape C (>1: force peaks then falls off, which allows controlled drifting). */
  tireShape: number;
  /** Maximum steering angle at standstill, rad. */
  steerMaxLow: number;
  /** Maximum steering angle at steerSpeedRef and above, rad (speed-sensitive steering). */
  steerMaxHigh: number;
  /** Speed at which steering reaches steerMaxHigh, m/s. */
  steerSpeedRef: number;
  /** Steering actuation rate, rad/s. */
  steerRate: number;
  /** Share of brake force on the front axle, 0..1. */
  frontBrakeBias: number;
  /** Rear tyre grip multiplier while the handbrake is held. */
  handbrakeGrip: number;
  /** Rear braking force while the handbrake is held, N. */
  handbrakeForce: number;
  /** Share of lateral load transfer taken by the front axle, 0..1. */
  frontRollShare: number;
  /** Passive yaw damping, N m s / rad. */
  yawDamping: number;
}

export const HERO_CAR: CarSpec = {
  name: "Breakwater Hero",
  mass: 1150,
  yawInertia: 1900,
  cgToFront: 1.15,
  cgToRear: 1.35,
  cgHeight: 0.5,
  trackWidth: 1.6,
  halfWidth: 0.95,
  halfLength: 2.15,
  maxEngineForce: 6800,
  maxBrakeForce: 12500,
  maxReverseForce: 4200,
  maxReverseSpeed: 9,
  maxSpeed: 46,
  dragCoeff: 0.42,
  rollingResist: 22,
  tireGrip: 1.25,
  tireStiffness: 9,
  tireShape: 1.55,
  steerMaxLow: 0.55,
  steerMaxHigh: 0.12,
  steerSpeedRef: 34,
  steerRate: 3.2,
  frontBrakeBias: 0.62,
  handbrakeGrip: 0.3,
  handbrakeForce: 5200,
  frontRollShare: 0.55,
  yawDamping: 180,
};
