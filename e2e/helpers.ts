import type { Page } from '@playwright/test';

let counter = 0;
/** Tests run in parallel against one database, so every address must be unique. */
export const uniqueEmail = (name: string) => `${name}-${process.pid}-${Date.now()}-${(counter += 1)}@example.com`;

/** Records anything the page tries to load that our own Content Security Policy blocks. */
export function watchPolicy(page: Page): string[] {
  const blocked: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) blocked.push(message.text().slice(0, 200));
  });
  return blocked;
}

/** Map tiles are decoration here. Leaving them out keeps test traffic off OpenStreetMap. */
export const blockTiles = (page: Page) => page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
