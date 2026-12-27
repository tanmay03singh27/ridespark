import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { blockTiles, uniqueEmail, watchPolicy } from './helpers.ts';

const TAMBARAM = { label: 'Tambaram, Chennai, Tamil Nadu, India', lat: 12.9249, lng: 80.1 };
const GUINDY = { label: 'Guindy, Chennai, Tamil Nadu, India', lat: 13.0067, lng: 80.2206 };

async function register(api: APIRequestContext, role: 'driver' | 'passenger') {
  const car = role === 'driver' ? { vehicle: 'Blue hatchback', plate: 'TN 01 AB 1234' } : {};
  const data = { name: `Screen ${role}`, email: uniqueEmail(role), password: 'a long enough password', phone: '+91 90000 33333', role, ...car };
  expect((await api.post('/api/auth/register', { data })).status()).toBe(201);
}

/** A driver with one confirmed passenger and one pending request, signed in on each page's own context. */
async function prepare(driver: APIRequestContext, passenger: APIRequestContext) {
  await Promise.all([register(driver, 'driver'), register(passenger, 'passenger')]);
  const offer = async (hours: number) => {
    const data = {
      origin: TAMBARAM,
      destination: GUINDY,
      departureTime: new Date(Date.now() + hours * 3_600_000).toISOString(),
      seatsTotal: 3,
      price: 60,
      notes: 'Pick-up outside the station.',
    };
    return (await (await driver.post('/api/rides', { data })).json()).id as string;
  };
  const [first, second] = [await offer(24), await offer(48)];
  const request = async (ride: string) =>
    (await (await passenger.post(`/api/rides/${ride}/bookings`, { data: { seats: 1, message: 'Hello' } })).json()).id as string;
  await driver.post(`/api/bookings/${await request(first)}/accept`);
  await request(second);
  return { first, second };
}

async function checkScreen(page: Page, path: string, name: string) {
  await page.goto(path);
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.getByText(/^Loading/)).toHaveCount(0);

  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, `${path} scrolls sideways`).toBeLessThanOrEqual(client);

  const { violations } = await new AxeBuilder({ page }).analyze();
  const summary = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 5).join(' | ')}`);
  expect.soft(summary, `${path} accessibility`).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
}

for (const [width, height] of [
  [390, 844],
  [820, 1180],
  [1366, 768],
]) {
  const viewport = { width, height };

  for (const who of ['visitor', 'driver', 'passenger'] as const) {
    test(`${who} screens fit ${width}px and have no accessibility violations`, async ({ browser }) => {
      const contexts = await Promise.all([0, 1, 2].map(() => browser.newContext({ viewport })));
      const [visitor, driver, passenger] = contexts;
      const { first, second } = await prepare(driver.request, passenger.request);
      const page = await { visitor, driver, passenger }[who].newPage();
      await blockTiles(page);
      const blocked = watchPolicy(page);
      const paths = {
        visitor: ['/', '/signup?role=driver', '/signin', '/rides', `/rides/${second}`, '/nowhere'],
        driver: [
          '/rides/new',
          `/rides/${first}/edit`,
          `/rides/${second}`,
          '/my/rides',
          '/dashboard/driver',
          '/notifications',
          '/profile',
        ],
        passenger: [`/rides/${first}`, '/my/bookings', '/dashboard/passenger', '/insights', '/notifications'],
      }[who];
      for (const [i, path] of paths.entries()) await checkScreen(page, path, `${width}-${who}-${i}`);
      expect(blocked).toEqual([]);
      await Promise.all(contexts.map((c) => c.close()));
    });
  }

  test(`the lab fits ${width}px and says its data is synthetic`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ['', '/radar', '/analysis', '/seed', '/graph', '/simulator', '/plan', '/growth', '/integration']) {
      await page.goto(`/lab${path}`);
      await expect(page.getByText('Synthetic demo data. Nothing in the lab')).toBeVisible();
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `/lab${path} scrolls sideways`).toBeLessThanOrEqual(0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${width}-lab${path.replace('/', '-')}.png` });
    }
  });
}

test('empty and error states, with a retry that works', async ({ page }) => {
  await blockTiles(page);
  await register(page.request, 'driver');
  for (const [path, text] of [
    ['/my/rides', 'No rides yet'],
    ['/my/bookings', 'No bookings yet'],
    ['/notifications', 'Nothing yet'],
    ['/dashboard/driver', 'Nothing coming up'],
    ['/dashboard/passenger', 'No confirmed trips ahead'],
    ['/rides?originLabel=Nowhere&originLat=0&originLng=0', 'No rides match yet'],
    ['/rides/00000000-0000-4000-8000-000000000000', 'Ride not found'],
  ]) {
    await page.goto(path);
    await expect(page.getByText(text)).toBeVisible();
  }

  await page.route('**/api/rides/mine', (route) => route.fulfill({ status: 500, body: 'oops' }));
  await page.goto('/my/rides');
  await expect(page.getByRole('alert').getByText('Something went wrong')).toBeVisible();
  await page.unroute('**/api/rides/mine');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No rides yet')).toBeVisible();
});

test('sign-in returns you to the page you asked for, using only the keyboard', async ({ page, playwright, baseURL }) => {
  const account = await playwright.request.newContext({ baseURL });
  const email = uniqueEmail('keyboard');
  await account.post('/api/auth/register', {
    data: { name: 'Key Board', email, password: 'a long enough password', phone: '+91 90000 44444', role: 'passenger' },
  });
  await account.dispose();

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();

  await page.goto('/my/bookings');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

  // Submitting an empty form moves focus to the first problem.
  await page.getByRole('button', { name: 'Sign in' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.keyboard.type(email);
  await page.keyboard.press('Tab');
  await page.keyboard.type('a long enough password');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'My bookings' })).toBeVisible();
});

test('the map draws the road route as a solid line, and a dashed one when routing is down', async ({ page }) => {
  await blockTiles(page);
  await register(page.request, 'driver');
  const departureTime = new Date(Date.now() + 86_400_000).toISOString();
  const data = { origin: TAMBARAM, destination: GUINDY, departureTime, seatsTotal: 2, price: 0 };
  const ride = await (await page.request.post('/api/rides', { data })).json();
  const line = page.locator('.leaflet-overlay-pane path');

  await page.goto(`/rides/${ride.id}`);
  await expect(line).toHaveAttribute('stroke', '#197552');
  await expect(line).not.toHaveAttribute('stroke-dasharray');

  await page.route('**/api/geo/route*', (route) => route.fulfill({ status: 503, json: { error: { code: 'x', message: 'down' } } }));
  await page.reload();
  await expect(page.getByText('the dashed line is straight')).toBeVisible();
  await expect(line).toHaveAttribute('stroke-dasharray', '6 8');
});
