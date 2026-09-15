export interface Community {
  id: string;
  name: string;
  region: string;
  members: number;
  potentialDrivers: number;
  potentialPassengers: number;
  routeDensity: number;
  routeOverlap: number;
  connectorScore: number;
  earlyAdopterPotential: number;
  communityCohesion: number;
  routeDemand: number;
  routeSupply: number;
  activationScore: number;
  peakTimes: string[];
}

export interface RouteCluster {
  id: string;
  communityId: string;
  label: string;
  origin: string;
  destination: string;
  demandDrivers: number;
  demandPassengers: number;
  overlapScore: number;
}

export type CandidateRole = 'Driver' | 'Passenger' | 'Connector' | 'Early Adopter';

export interface CandidateUser {
  id: string;
  communityId: string;
  routeId: string;
  driverScore: number;
  passengerScore: number;
  connectorScore: number;
  earlyAdopterScore: number;
  routeOverlap: number;
  networkCentrality: number;
  primaryRole: CandidateRole;
  seedScore: number;
  reason: string;
  routeContribution: string;
  networkContribution: string;
  whyThisMatters: string;
}

export interface Ride {
  id: string;
  communityId: string;
  routeId: string;
  userId: string;
  role: 'driver' | 'passenger';
  day: number;
}

export interface RideRequest {
  id: string;
  communityId: string;
  routeId: string;
  userId: string;
  status: 'matched' | 'pending' | 'expired';
}

export interface SeedGroupResult {
  users: CandidateUser[];
  routeCoverage: number;
  expectedNetworkReach: number;
  roleDiversity: 'High' | 'Medium' | 'Low';
  expectedFirstRideProbability: number;
  selectedReasons: string[];
}

export interface SimulationStep {
  label: string;
  activeUsers: number;
  delta?: string;
}

export interface SimulationResult {
  strategic: SimulationStep[];
  random: SimulationStep[];
}

export interface SimulationConfig {
  seedActivationRate: number;
  rideConversionRate: number;
  referralRate: number;
  retentionRate: number;
}

export interface ActivationPhase {
  phase: number;
  title: string;
  description: string;
}

export interface ActivationPlan {
  communityName: string;
  phases: ActivationPhase[];
  expectedFirstRides: number;
  expectedUsersActivated: number;
  expectedRouteCoverage: number;
  expectedGrowthMultiplier: number;
}
