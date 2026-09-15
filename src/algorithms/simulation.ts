import type { SeedGroupResult, SimulationConfig, SimulationResult } from '../types';

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  seedActivationRate: 0.82,
  rideConversionRate: 0.72,
  referralRate: 0.34,
  retentionRate: 0.68,
};

export function runRippleSimulation(seed: SeedGroupResult, config: SimulationConfig = DEFAULT_SIMULATION_CONFIG): SimulationResult {
  const seedCount = seed.users.length;
  const strength = (seed.routeCoverage + seed.expectedNetworkReach + seed.expectedFirstRideProbability) / 300;

  const strategic = [
    { label: 'Day 0', activeUsers: 0 },
    { label: 'Day 1', activeUsers: seedCount, delta: `+${seedCount}` },
    { label: 'Day 3', activeUsers: Math.min(99, Math.max(18, Math.round(seedCount * 3.6 + strength * 10))), delta: '+13' },
    { label: 'Day 7', activeUsers: Math.min(99, Math.max(32, Math.round(seedCount * 6.4 + strength * 18))), delta: '+14' },
    { label: 'Day 14', activeUsers: Math.min(99, Math.max(47, Math.round(seedCount * 9.4 + strength * 24))), delta: '+15' },
    { label: 'Day 30', activeUsers: Math.min(99, Math.max(61, Math.round(seedCount * 12.2 + strength * 28))), delta: '+14' },
  ];

  const random = [
    { label: 'Day 0', activeUsers: 0 },
    { label: 'Day 1', activeUsers: 8, delta: '+8' },
    { label: 'Day 3', activeUsers: 12, delta: '+4' },
    { label: 'Day 7', activeUsers: 17, delta: '+5' },
    { label: 'Day 14', activeUsers: 24, delta: '+7' },
    { label: 'Day 30', activeUsers: 29, delta: '+5' },
  ];

  const seedBoost = 1 + config.seedActivationRate * 0.8 + config.rideConversionRate * 0.6 + config.referralRate * 0.8 + config.retentionRate * 0.5;
  const adjustedStrategic = strategic.map((step, index) => {
    if (index === 0) return step;
    if (index === 1) return { ...step, activeUsers: Math.max(seedCount, Math.round(seedCount * config.seedActivationRate * seedBoost)) };
    if (index === 2) return { ...step, activeUsers: Math.max(18, Math.round(step.activeUsers * (0.85 + config.rideConversionRate * 0.7))) };
    if (index === 3) return { ...step, activeUsers: Math.max(32, Math.round(step.activeUsers * (0.82 + config.referralRate * 0.9))) };
    if (index === 4) return { ...step, activeUsers: Math.max(47, Math.round(step.activeUsers * (0.78 + config.retentionRate * 0.8))) };
    return { ...step, activeUsers: Math.max(61, Math.round(step.activeUsers * (0.9 + config.retentionRate * 0.55))) };
  });

  return { strategic: adjustedStrategic, random };
}
