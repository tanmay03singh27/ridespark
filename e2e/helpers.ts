import type { Page } from '@playwright/test';

let counter = 0;
/** Tests run in parallel against one database, so every address must be unique. */
export const uniqueEmail = (name: string) => `${name}-${process.pid}-${Date.now()}-${(counter += 1)}@example.com`;

/** Map tiles are decoration here. Leaving them out keeps test traffic off OpenStreetMap. */
export const blockTiles = (page: Page) => page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
