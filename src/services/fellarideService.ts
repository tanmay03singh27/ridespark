import { communities, routes, users, rides, requests } from '../data/generator';
import type { Community, RouteCluster, CandidateUser, Ride, RideRequest } from '../types';

/**
 * fellarideService is the single boundary between RideSpark's intelligence
 * layer and FellaRide's rider data. Today it reads the synthetic dataset
 * bundled with this prototype. In production, every function below would
 * be swapped for a real FellaRide API call — nothing else in the app
 * would need to change, since pages only ever import from this file.
 */

export interface SyncResult {
  status: 'DEMO MODE';
  dataSource: 'Synthetic FellaRide Dataset';
  communitiesLoaded: number;
  usersLoaded: number;
  routesLoaded: number;
  ridesLoaded: number;
  requestsLoaded: number;
  syncedAt: string;
}

export async function fetchCommunities(): Promise<Community[]> {
  return communities;
}

// These names mirror the future authorized adapter contract.
export const getCommunities = fetchCommunities;

export async function fetchRoutes(): Promise<RouteCluster[]> {
  return routes;
}
export const getRoutes = fetchRoutes;

export async function fetchUsers(): Promise<CandidateUser[]> {
  return users;
}
export const getUsers = fetchUsers;

export async function fetchRides(): Promise<Ride[]> {
  return rides;
}
export const getRides = fetchRides;

export async function fetchRequests(): Promise<RideRequest[]> {
  return requests;
}
export const getRideRequests = fetchRequests;

export async function getCommunityActivity() {
  return { communities: communities.length, rides: rides.length, requests: requests.length, activeUsers: users.filter((user) => user.seedScore > 70).length };
}

export async function sendActivationPlan(plan: unknown) {
  return { accepted: true, mode: 'DEMO MODE' as const, plan };
}

export async function syncDemoData(): Promise<SyncResult> {
  // Simulate network latency for the demo "Sync" button.
  await new Promise((resolve) => setTimeout(resolve, 900));
  return {
    status: 'DEMO MODE',
    dataSource: 'Synthetic FellaRide Dataset',
    communitiesLoaded: communities.length,
    usersLoaded: users.length,
    routesLoaded: routes.length,
    ridesLoaded: rides.length,
    requestsLoaded: requests.length,
    syncedAt: new Date().toLocaleTimeString(),
  };
}
