import type { CandidateRole, CandidateUser, Community, RouteCluster } from '../types';

export const SEED_SCORE_WEIGHTS = {
  driver: 0.28,
  connector: 0.24,
  earlyAdopter: 0.22,
  routeOverlap: 0.16,
  passenger: 0.10,
} as const;

export function computeNetworkCentrality(user: Pick<CandidateUser, 'connectorScore' | 'routeOverlap' | 'earlyAdopterScore'>): number {
  return Math.min(99, Math.round(user.connectorScore * 0.45 + user.routeOverlap * 0.35 + user.earlyAdopterScore * 0.2));
}

export function getPrimaryRole(user: Pick<CandidateUser, 'driverScore' | 'passengerScore' | 'connectorScore' | 'earlyAdopterScore'>): CandidateRole {
  if (user.driverScore >= 72 && user.connectorScore >= 60) return 'Driver';
  if (user.passengerScore >= 72 && user.connectorScore >= 58) return 'Passenger';
  if (user.connectorScore >= 70) return 'Connector';
  if (user.earlyAdopterScore >= 72) return 'Early Adopter';
  if (user.driverScore >= user.passengerScore) return 'Driver';
  return 'Passenger';
}

export function recomputeSeedScore(u: CandidateUser): number {
  return Math.round(
    u.driverScore * SEED_SCORE_WEIGHTS.driver +
    u.connectorScore * SEED_SCORE_WEIGHTS.connector +
    u.earlyAdopterScore * SEED_SCORE_WEIGHTS.earlyAdopter +
    u.routeOverlap * SEED_SCORE_WEIGHTS.routeOverlap +
    u.passengerScore * SEED_SCORE_WEIGHTS.passenger
  );
}

export function buildCandidateNarratives(user: CandidateUser): CandidateUser {
  const routeContribution = user.routeOverlap >= 80
    ? `High overlap on ${user.routeId} gives this user a fast path to fill an underserved corridor.`
    : `This user adds recurring traction to ${user.routeId} by balancing drivers and riders in the same commute window.`;

  const matchComment = user.connectorScore >= 75
    ? 'Strong connector network'
    : user.earlyAdopterScore >= 75
      ? 'High early-adopter pull'
      : 'Good route stability';

  const networkContribution = `${matchComment} + ${user.networkCentrality} network centrality means a small activation here compounds outward.`;
  const whyThisMatters = user.driverScore >= user.passengerScore
    ? `High driver potential + strong overlap with an underserved route + strong network connectivity.`
    : `Strong passenger demand + good route fit + early-adopter momentum make this a useful first activation.`;

  return {
    ...user,
    routeContribution,
    networkContribution,
    whyThisMatters,
  };
}

export function usersForCommunity(users: CandidateUser[], communityId: string): CandidateUser[] {
  return users.filter((u) => u.communityId === communityId).sort((a, b) => b.seedScore - a.seedScore);
}

export function routesForCommunity(routes: RouteCluster[], communityId: string): RouteCluster[] {
  return routes.filter((r) => r.communityId === communityId).sort((a, b) => b.overlapScore - a.overlapScore);
}

export function topRoutesLabel(routes: RouteCluster[]): string[] {
  return routes.slice(0, 3).map((r) => r.label);
}

export function communityRank(communities: Community[]): Community[] {
  return [...communities].sort((a, b) => b.activationScore - a.activationScore);
}
