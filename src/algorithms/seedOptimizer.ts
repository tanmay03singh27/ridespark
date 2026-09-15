import type { CandidateUser, RouteCluster, SeedGroupResult } from '../types';

export function findBestSeedGroup(
  candidates: CandidateUser[],
  communityRoutes: RouteCluster[],
  groupSize = 5
): SeedGroupResult {
  const pool = [...candidates].sort((a, b) => b.seedScore - a.seedScore || b.networkCentrality - a.networkCentrality);
  const coveredRoutes = new Set<string>();
  const selected: CandidateUser[] = [];
  const remaining = [...pool];
  const selectedReasons: string[] = [];
  const targetSize = Math.min(Math.max(5, groupSize), Math.min(5, pool.length || 5));

  while (selected.length < targetSize && remaining.length > 0) {
    let bestIndex = 0;
    let bestGain = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const route = communityRoutes.find((r) => r.id === candidate.routeId);
      const isNewRoute = route && !coveredRoutes.has(route.id);
      const routeValue = isNewRoute ? (route.overlapScore * 1.15 + (route.demandPassengers - route.demandDrivers) * 0.1) : 0;
      const networkValue = candidate.networkCentrality * 0.9;
      const roleBonus = selected.some((user) => user.primaryRole === candidate.primaryRole) ? 0 : 18;
      const balanceBonus = candidate.primaryRole === 'Driver' && selected.filter((user) => user.primaryRole === 'Passenger').length === 0 ? 12 : 0;
      const adopterBonus = candidate.earlyAdopterScore >= 75 ? 14 : 0;
      const candidateGain = routeValue + networkValue + roleBonus + adopterBonus + balanceBonus + candidate.seedScore * 0.35;

      if (candidateGain > bestGain) {
        bestGain = candidateGain;
        bestIndex = i;
      }
    }

    const chosen = remaining.splice(bestIndex, 1)[0];
    selected.push(chosen);
    coveredRoutes.add(chosen.routeId);

    const reason = chosen.connectorScore >= 80
      ? 'High network connectivity'
      : chosen.routeOverlap >= 80
        ? 'High-demand route coverage'
        : chosen.earlyAdopterScore >= 75
          ? 'Strong early-adopter potential'
          : 'Coherent driver-passenger coverage';

    selectedReasons.push(`${chosen.id} — ${reason}`);
  }

  const totalCoverage = communityRoutes.length ? Math.round((coveredRoutes.size / communityRoutes.length) * 100) : 0;
  const avgNetworkReach = selected.reduce((sum, user) => sum + user.networkCentrality, 0) / (selected.length || 1);
  const avgSeedStrength = selected.reduce((sum, user) => sum + user.seedScore, 0) / (selected.length || 1);
  const avgEarlyAdopter = selected.reduce((sum, user) => sum + user.earlyAdopterScore, 0) / (selected.length || 1);

  const expectedNetworkReach = Math.min(99, Math.round(avgNetworkReach * 0.62 + totalCoverage * 0.38));
  const expectedFirstRideProbability = Math.min(99, Math.round(avgSeedStrength * 0.42 + avgEarlyAdopter * 0.34 + totalCoverage * 0.24));
  const roleDiversity = new Set(selected.map((user) => user.primaryRole)).size >= 3 ? 'High' : new Set(selected.map((user) => user.primaryRole)).size === 2 ? 'Medium' : 'Low';

  return {
    users: selected,
    routeCoverage: totalCoverage,
    expectedNetworkReach,
    roleDiversity,
    expectedFirstRideProbability,
    selectedReasons,
  };
}
