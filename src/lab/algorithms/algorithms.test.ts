import { describe, expect, it } from 'vitest';
import { communities, routes, users } from '../data/generator';
import { communityRank, routesForCommunity, usersForCommunity } from './scoring';
import { findBestSeedGroup } from './seedOptimizer';
import { runRippleSimulation } from './simulation';

/** Pins what the original algorithms produce, so moving them into the lab cannot change a result. */
describe('lab algorithms', () => {
  const ranked = communityRank(communities);
  const alpha = ranked.find((c) => c.name === 'Campus Alpha')!;
  const group = findBestSeedGroup(usersForCommunity(users, alpha.id), routesForCommunity(routes, alpha.id), 5);

  it('ranks communities by activation score', () => {
    expect(ranked).toHaveLength(20);
    const scores = ranked.map((c) => c.activationScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('picks the same seed group and projection every time', () => {
    expect({ seeds: group.users.map((u) => u.id), coverage: group.routeCoverage, reach: group.expectedNetworkReach }).toMatchInlineSnapshot(`
      {
        "coverage": 100,
        "reach": 91,
        "seeds": [
          "U-127",
          "U-221",
          "U-297",
          "U-281",
          "U-091",
        ],
      }
    `);
    expect(runRippleSimulation(group).strategic.map((s) => s.activeUsers)).toMatchInlineSnapshot(`
      [
        0,
        11,
        37,
        55,
        91,
        111,
      ]
    `);
  });
});
