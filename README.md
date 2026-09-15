# RideSpark

**Spark the first rides. Grow the community.**

RideSpark is a launch-intelligence dashboard for **FellaRide**, an existing carpooling app.
It does not book rides, track drivers, handle chat, or process payments — FellaRide already
does that. RideSpark's only job is to answer five questions before FellaRide launches in a
new community:

1. Which community should FellaRide launch in?
2. Who are the best first users to activate?
3. What routes have the highest potential?
4. What happens if we activate those users?
5. What action plan should FellaRide follow?

## Product workflow

`Community -> Analyze -> Identify people -> Select seeds -> Simulate growth -> Activation plan`

RideSpark is an intelligence and activation layer. FellaRide remains responsible for communities,
ride matching, ride requests, coordination, verification, tracking and the consumer ride experience.
This prototype intentionally does not include booking, payments, live GPS, chat, ratings or a driver
marketplace.

All data in this prototype is **synthetic** — 20 communities, 500 anonymized users (`U-001`…`U-500`),
50 route clusters, 100 rides, and 100 ride requests, generated deterministically at build time.
No API keys, no real user data, no live FellaRide access.

## Running it

```bash
npm install
npm run dev
```

Then open the printed local URL (typically `http://localhost:5173`).

To build a production bundle:

```bash
npm run build
npm run preview
```

## What's inside

| Screen | What it shows |
|---|---|
| **Community Radar** | All 20 communities ranked by Activation Score |
| **Community Analysis** | Deep dive on the selected community — top routes, demand, peak times |
| **Seed Users** | Candidate users scored on driver/connector/early-adopter/route-overlap signals |
| **Network Graph** | Schematic graph of users → routes → community, seed users highlighted |
| **Ripple Simulator** | Projects growth from the recommended seed group vs. random invitations |
| **Activation Plan** | A 5-phase rollout plan generated from the seed group and top route |
| **Integration** | Demo-mode status page showing today's synthetic pipeline vs. the future FellaRide API pipeline |
| **Dashboard** | Executive launch recommendation for the selected community |
| **Growth** | Simulated Day 0 to Day 30 activation trajectory |

## Code structure

```
src/
  algorithms/
    scoring.ts        seed-score weighting shared across pages
    seedOptimizer.ts  greedy set-cover seed group selection (not hardcoded)
    simulation.ts     deterministic ripple growth model
  components/         Sidebar, TopBar, shared UI primitives
  data/
    generator.ts      seeded synthetic data generator (deterministic PRNG)
  pages/              one file per sidebar screen
  services/
    fellarideService.ts  the only boundary to "FellaRide's data" — reads
                          synthetic data today, swap for real API calls later
  types/              shared TypeScript interfaces
```

## Suggested demo flow for judges

1. **Community Radar** — show the ranked list, pick the top community.
2. **Community Analysis** — show route demand and peak times for that community.
3. **Seed Users → "Find Best Seed Group"** — run the greedy optimizer live.
4. **Network Graph** — point out how few seed users already touch most routes.
5. **Ripple Simulator → "Run Simulation"** — the headline moment: strategic vs. random activation.
6. **Activation Plan** — the concrete phase-by-phase handoff to FellaRide.
7. **Integration** — reassure judges this is intelligence-only, demo-mode, no real FellaRide access claimed.

## Notes on the algorithms

- **Seed Score** is a fixed weighted sum (driver 28%, connector 24%, early-adopter 22%,
  route overlap 16%, passenger 10%) — see `algorithms/scoring.ts`.
- **Seed group selection** is a greedy marginal-gain loop over route coverage + seed score,
  not a lookup table — change the underlying users/routes and the recommended group changes.
- **Ripple simulation** derives every stage's multiplier from the seed group's own route
  coverage, network reach, and first-ride probability, so a stronger seed group visibly
  produces a stronger ripple.

All projections are labeled as simulated and based on synthetic data. RideSpark makes no
claim of real FellaRide results or live API access.

## Architecture and integration

The local adapter in `src/services/fellarideService.ts` exposes `getCommunities`, `getUsers`,
`getRides`, `getRideRequests`, `getRoutes`, `getCommunityActivity` and `sendActivationPlan`.
They currently return deterministic local data. The future path is an authorized FellaRide API or
event stream feeding the same adapter boundary; no live integration is present in this prototype.

## Privacy approach

The dataset contains only anonymized IDs (`U-001` through `U-500`) and aggregate synthetic signals.
There is no private social-media scraping and no personal information. A production deployment must
use consent-based engagement and the minimum necessary authorized fields.

## Demo walkthrough

1. Open Dashboard with `Campus Alpha` selected.
2. Use Analyze Community to inspect route demand and synthetic mobility clusters.
3. Open Seed Intelligence and choose **Find Best Seed Group**.
4. Use Network Graph to filter to and inspect the recommended seeds.
5. Run Ripple Simulator with the configurable activation, conversion, referral and retention inputs.
6. Open Activation Plan for the six-phase rollout queue.
7. Finish on Growth and FellaRide Integration to show the simulated outcome and honest adapter boundary.

## Deployment and roadmap

Run `npm run build`, then serve `dist/` with any static host. No API keys or environment variables
are required for the demo. Future work includes an authorized FellaRide adapter, event-stream
ingestion, calibrated activation models, experiment measurement, consent controls and observability.
