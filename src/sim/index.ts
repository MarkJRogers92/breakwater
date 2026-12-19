// Public surface of the Breakwater race simulation. Renderer-agnostic, deterministic, SI units.
export { FIXED_DT, createRace, stepRace, resetPlayer, snapshotRace } from "./race.ts";
export type {
  RaceInput,
  RaceState,
  RaceSnapshot,
  RacerState,
  RacerSnapshot,
  RaceEvent,
  RaceOptions,
  SlingshotState,
  SlingshotFailReason,
  RacerAIState,
} from "./race.ts";
export { HERO_CAR } from "./car.ts";
export type { CarSpec } from "./car.ts";
export { HARBOR, buildCourse, courseSampleAt, projectOnCourse } from "./course.ts";
export type {
  Course,
  CourseDefinition,
  TrackSample,
  TrackProjection,
  TrackRegion,
  RegionKind,
  DriftZone,
  ZoneDefinition,
  CourseCheckpoint,
  GridSlot,
} from "./course.ts";
