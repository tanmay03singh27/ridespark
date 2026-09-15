import type { Community, RouteCluster, CandidateUser, Ride, RideRequest } from '../types';
import { buildCandidateNarratives, computeNetworkCentrality, getPrimaryRole, recomputeSeedScore } from '../algorithms/scoring';

function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(88421);
const randInt = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const randFloat = (min: number, max: number) => rand() * (max - min) + min;
const pick = <T,>(arr: T[]): T => arr[randInt(0, arr.length - 1)];

const COMMUNITY_NAMES = [
  'Campus Alpha', 'Tech Park Central', 'University District', 'Corporate Hub North',
  'Residential Cluster East', 'Innovation Quarter', 'Metro Business Bay', 'Riverside Commons',
  'Sunrise IT Corridor', 'North Gate Campus', 'Lakeview Enclave', 'Old Town Junction',
  'Greenfield Institute', 'Harbor Tech Zone', 'Eastwood Residences', 'Central Station District',
  'Hillcrest University', 'Silicon Crescent', 'Southgate Industrial Park', 'Meadowbrook Heights',
];

const AREAS = [
  'Tambaram', 'Guduvanchery', 'Potheri', 'Chengalpattu', 'Vandalur', 'Urapakkam',
  'Perungalathur', 'Singaperumal Koil', 'Maraimalai Nagar', 'Kattankulathur',
  'Tirumudivakkam', 'Mudichur', 'Pallavaram', 'Selaiyur', 'Chromepet',
];

const PEAK_WINDOWS = ['7:30–9:00 AM', '8:00–9:30 AM', '5:30–7:00 PM', '6:00–7:30 PM', '9:00–10:30 AM'];

const COMMUNITY_PRESETS: Record<string, Partial<Community>> = {
  'Campus Alpha': {
    members: 4200,
    potentialDrivers: 410,
    potentialPassengers: 980,
    routeDensity: 8.7,
    routeOverlap: 88,
    connectorScore: 92,
    earlyAdopterPotential: 90,
    communityCohesion: 86,
    routeDemand: 960,
    routeSupply: 420,
    activationScore: 91,
    peakTimes: ['7:30–9:00 AM', '8:00–9:30 AM'],
  },
  'Tech Park Central': {
    members: 3900,
    potentialDrivers: 352,
    potentialPassengers: 830,
    routeDensity: 7.8,
    routeOverlap: 79,
    connectorScore: 82,
    earlyAdopterPotential: 80,
    communityCohesion: 78,
    routeDemand: 780,
    routeSupply: 360,
    activationScore: 78,
    peakTimes: ['8:00–9:30 AM', '5:30–7:00 PM'],
  },
  'University District': {
    members: 5100,
    potentialDrivers: 290,
    potentialPassengers: 1180,
    routeDensity: 6.9,
    routeOverlap: 64,
    connectorScore: 71,
    earlyAdopterPotential: 76,
    communityCohesion: 71,
    routeDemand: 890,
    routeSupply: 310,
    activationScore: 64,
    peakTimes: ['7:30–9:00 AM', '9:00–10:30 AM'],
  },
};

function buildCommunities(): Community[] {
  return COMMUNITY_NAMES.map((name, i) => {
    const preset = COMMUNITY_PRESETS[name] ?? {};
    const members = Math.max(1200, Math.round(preset.members ?? randInt(1500, 9800)));
    const potentialDrivers = Math.max(90, Math.round(preset.potentialDrivers ?? members * randFloat(0.04, 0.09)));
    const potentialPassengers = Math.max(180, Math.round(preset.potentialPassengers ?? members * randFloat(0.12, 0.24)));
    const routeDensity = preset.routeDensity ?? randFloat(2.5, 9.5);
    const routeOverlap = Math.max(30, Math.min(96, preset.routeOverlap ?? randInt(38, 92)));
    const connectorScore = Math.max(20, Math.min(96, preset.connectorScore ?? randInt(30, 96)));
    const earlyAdopterPotential = Math.max(24, Math.min(96, preset.earlyAdopterPotential ?? randInt(30, 92)));
    const communityCohesion = Math.max(35, Math.min(96, preset.communityCohesion ?? randInt(45, 92)));
    const routeDemand = Math.max(200, Math.round(preset.routeDemand ?? potentialPassengers * randFloat(0.52, 0.8)));
    const routeSupply = Math.max(140, Math.round(preset.routeSupply ?? potentialDrivers * randFloat(0.7, 1.2)));

    const activationScore = Math.min(
      99,
      Math.round(
        routeOverlap * 0.26 +
        connectorScore * 0.22 +
        communityCohesion * 0.18 +
        earlyAdopterPotential * 0.12 +
        Math.min(100, routeDensity * 8.5) * 0.12 +
        Math.min(100, (potentialDrivers / Math.max(1, potentialPassengers)) * 230) * 0.1
      )
    );

    return {
      id: `C-${String(i + 1).padStart(3, '0')}`,
      name,
      region: pick(AREAS),
      members,
      potentialDrivers,
      potentialPassengers,
      routeDensity: Number((routeDensity).toFixed(1)),
      routeOverlap,
      connectorScore,
      earlyAdopterPotential,
      communityCohesion,
      routeDemand,
      routeSupply,
      activationScore: preset.activationScore ?? activationScore,
      peakTimes: preset.peakTimes ?? [pick(PEAK_WINDOWS), pick(PEAK_WINDOWS)].filter((v, idx, arr) => arr.indexOf(v) === idx),
    };
  }).sort((a, b) => b.activationScore - a.activationScore);
}

function buildRoutes(communities: Community[]): RouteCluster[] {
  const routes: RouteCluster[] = [];
  let n = 0;

  for (const community of communities) {
    const routeCount = randInt(2, 4);
    const usedOrigins = new Set<string>();

    for (let i = 0; i < routeCount && n < 50; i += 1) {
      n += 1;
      let origin = pick(AREAS);
      let guard = 0;
      while (usedOrigins.has(origin) && guard++ < 10) origin = pick(AREAS);
      usedOrigins.add(origin);

      const demandPassengers = Math.max(28, Math.round(community.routeDemand * randFloat(0.23, 0.38)));
      const demandDrivers = Math.max(10, Math.round(community.routeSupply * randFloat(0.22, 0.36)));
      const overlapScore = Math.min(98, Math.max(38, Math.round(community.routeOverlap * randFloat(0.8, 1.2))));

      routes.push({
        id: `R-${String(n).padStart(3, '0')}`,
        communityId: community.id,
        label: `${origin} → ${community.name.split(' ')[0]}`,
        origin,
        destination: community.name,
        demandDrivers,
        demandPassengers,
        overlapScore,
      });
    }
  }

  return routes.slice(0, 50);
}

function buildUsers(communities: Community[], routes: RouteCluster[]): CandidateUser[] {
  const users: CandidateUser[] = [];

  for (let i = 0; i < 500; i += 1) {
    const community = pick(communities);
    const communityRoutes = routes.filter((route) => route.communityId === community.id);
    const route = communityRoutes.length ? pick(communityRoutes) : pick(routes);
    const driverScore = randInt(20, 98);
    const passengerScore = randInt(20, 98);
    const connectorScore = randInt(15, 98);
    const earlyAdopterScore = randInt(20, 98);
    const routeOverlap = randInt(30, 98);

    const networkCentrality = computeNetworkCentrality({ connectorScore, routeOverlap, earlyAdopterScore });
    const primaryRole = getPrimaryRole({ driverScore, passengerScore, connectorScore, earlyAdopterScore });
    const seedScore = recomputeSeedScore({
      id: `U-${String(i + 1).padStart(3, '0')}`,
      communityId: community.id,
      routeId: route.id,
      driverScore,
      passengerScore,
      connectorScore,
      earlyAdopterScore,
      routeOverlap,
      networkCentrality,
      primaryRole,
      seedScore: 0,
      reason: '',
      routeContribution: '',
      networkContribution: '',
      whyThisMatters: '',
    } as CandidateUser);

    const baseUser: CandidateUser = {
      id: `U-${String(i + 1).padStart(3, '0')}`,
      communityId: community.id,
      routeId: route.id,
      driverScore,
      passengerScore,
      connectorScore,
      earlyAdopterScore,
      routeOverlap,
      networkCentrality,
      primaryRole,
      seedScore,
      reason: buildReason(driverScore, connectorScore, routeOverlap, route.label),
      routeContribution: '',
      networkContribution: '',
      whyThisMatters: '',
    };

    users.push(buildCandidateNarratives(baseUser));
  }

  const campusAlphaId = communities.find((community) => community.name === 'Campus Alpha')?.id ?? communities[0]?.id;
  const campusAlphaRoutes = routes.filter((route) => route.communityId === campusAlphaId);

  const demoUsers = [
    { id: 'U-127', driverScore: 91, passengerScore: 62, connectorScore: 88, earlyAdopterScore: 86, routeOverlap: 93 },
    { id: 'U-042', driverScore: 69, passengerScore: 90, connectorScore: 83, earlyAdopterScore: 81, routeOverlap: 78 },
    { id: 'U-091', driverScore: 76, passengerScore: 94, connectorScore: 80, earlyAdopterScore: 88, routeOverlap: 82 },
    { id: 'U-312', driverScore: 92, passengerScore: 61, connectorScore: 74, earlyAdopterScore: 79, routeOverlap: 89 },
    { id: 'U-221', driverScore: 63, passengerScore: 76, connectorScore: 92, earlyAdopterScore: 90, routeOverlap: 84 },
  ];

  demoUsers.forEach((demo, index) => {
    const userIndex = users.findIndex((user) => user.id === demo.id);
    const route = campusAlphaRoutes[index % campusAlphaRoutes.length] ?? campusAlphaRoutes[0];
    if (userIndex >= 0 && route) {
      const primaryRole = getPrimaryRole(demo);
      const networkCentrality = computeNetworkCentrality(demo);
      const seedScore = recomputeSeedScore({
        ...demo,
        id: demo.id,
        communityId: campusAlphaId,
        routeId: route.id,
        networkCentrality,
        primaryRole,
        seedScore: 0,
        reason: '',
        routeContribution: '',
        networkContribution: '',
        whyThisMatters: '',
      } as CandidateUser);

      users[userIndex] = buildCandidateNarratives({
        ...demo,
        id: demo.id,
        communityId: campusAlphaId,
        routeId: route.id,
        networkCentrality,
        primaryRole,
        seedScore,
        reason: buildReason(demo.driverScore, demo.connectorScore, demo.routeOverlap, route.label),
        routeContribution: `${demo.routeOverlap}% route overlap on ${route.label} supports the first-ride win rate.`,
        networkContribution: `${primaryRole} + ${networkCentrality} network centrality makes this user disproportionately valuable to the corridor.` ,
        whyThisMatters: `High ${primaryRole.toLowerCase()} potential + strong overlap with an underserved route + strong network connectivity.`,
      });
    }
  });

  return users.sort((a, b) => b.seedScore - a.seedScore);
}

function buildReason(driverScore: number, connectorScore: number, overlap: number, routeLabel: string): string {
  if (driverScore > 80 && connectorScore > 75) {
    return `Selected because this user overlaps with a high-demand route (${routeLabel}) and connects multiple mobility clusters.`;
  }
  if (overlap > 80) {
    return `Strong route overlap on ${routeLabel} makes this user likely to find a match on their very first trip.`;
  }
  if (connectorScore > 80) {
    return `Bridges several rider groups around ${routeLabel}, so activating them carries the network outward faster.`;
  }
  return `Consistent commuter on ${routeLabel} with steady demand signals on both sides of the ride.`;
}

function buildRides(routes: RouteCluster[], users: CandidateUser[]): Ride[] {
  const rides: Ride[] = [];
  for (let i = 0; i < 100; i += 1) {
    const user = pick(users);
    const route = routes.find((r) => r.id === user.routeId) ?? pick(routes);
    rides.push({
      id: `RD-${String(i + 1).padStart(3, '0')}`,
      communityId: route.communityId,
      routeId: route.id,
      userId: user.id,
      role: rand() > 0.55 ? 'passenger' : 'driver',
      day: randInt(1, 30),
    });
  }
  return rides;
}

function buildRequests(routes: RouteCluster[], users: CandidateUser[]): RideRequest[] {
  const statuses: RideRequest['status'][] = ['matched', 'pending', 'expired'];
  const requests: RideRequest[] = [];
  for (let i = 0; i < 100; i += 1) {
    const user = pick(users);
    const route = routes.find((r) => r.id === user.routeId) ?? pick(routes);
    requests.push({
      id: `REQ-${String(i + 1).padStart(3, '0')}`,
      communityId: route.communityId,
      routeId: route.id,
      userId: user.id,
      status: pick(statuses),
    });
  }
  return requests;
}

export const communities = buildCommunities();
export const routes = buildRoutes(communities);
export const users = buildUsers(communities, routes);
export const rides = buildRides(routes, users);
export const requests = buildRequests(routes, users);
