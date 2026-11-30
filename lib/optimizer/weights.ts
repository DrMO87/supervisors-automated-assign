import type { SolverWeights } from './types';

// One set of weights, used by the solver AND by the evaluator that scores both timetables, so the before/after
// comparison is like for like. A bigger weight means the problem matters more.
export const OPTIMIZER_WEIGHTS: SolverWeights = {
  short: 1_000_000, // a place with nobody in it
  violation: 500_000, // a person kept in a place the rules do not allow (e.g. a health-room restriction)
  acting: 100_000, // someone standing in outside their normal role
  crossBuilding: 150_000, // a person running between two buildings with 15 minutes or less between exams (the biggest practical problem)
  capExcess: 50_000, // each point a peer group is above the configured workload spread cap
  spread: 3_000, // each point of workload spread (max - min) inside a peer group
  consecutive: 1_500, // two shifts in adjacent periods of one day
  daily: 2_000, // each shift above the daily limit
  daily2: 6_000, // each further shift two above the daily limit
  hours: 100, // each 15 minutes above the preferred weekly hours
  feeding: 800, // a feeding mother above her early-leave day allowance
  days: 200, // each working day used (fewer days on campus is better)
};
