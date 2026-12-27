import { lazy } from 'react';

// Both use the chart library, which most visits never need.
export const InsightsPage = lazy(() => import('./InsightsPage').then((m) => ({ default: m.InsightsPage })));
export const LabApp = lazy(() => import('../lab/LabApp'));
