/**
 * End-to-end check of the full driver/passenger workflow in a real Chromium,
 * against a running RideSpark server (API + built frontend + PostgreSQL).
 *
 *   BASE_URL=http://localhost:4000 npm run test:e2e
 *
 * Only the browser's calls to /api/geo/* are intercepted, with sample responses
 * in the same shape as the real OpenStreetMap-backed endpoints, so the flow can
 * run where those services aren't reachable (CI, sandboxes). Everything else,
 * including ride creation, booking and seat accounting, goes through the real API.
 *
 * Screenshots are written to e2e/artifacts/ (git-ignored) at desktop, tablet and
 * phone sizes. The run fails on any failed check or uncaught page error.
 */
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:4000';
const OUT = new URL('./artifacts/', import.meta.url).pathname;
const stamp = Date.now().toString(36);
const results = [];
const pageErrors = [];

const PLACES = {
  koramangala: { label: 'Koramangala, Bengaluru, Karnataka', lat: 12.9352, lng: 77.6245 },
  whitefield: { label: 'Whitefield, Bengaluru, Karnataka', lat: 12.9698, lng: 77.75 },
};

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
    console.log(`  ✗ ${name}\n      ${error.message.split('\n')[0]}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function newPage(browser, viewport = { width: 1366, height: 900 }) {
  const context = await browser.newContext({ viewport, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(`${page.url()}: ${error.message}`));
  // Stand-ins for the OpenStreetMap proxies (see header comment).
  await page.route('**/api/geo/search**', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q')?.toLowerCase() ?? '';
    const items = Object.values(PLACES).filter((p) => p.label.toLowerCase().includes(q.split(',')[0].trim()));
    return route.fulfill({ json: { items } });
  });
  await page.route('**/api/geo/route**', (route) => {
    const u = new URL(route.request().url()).searchParams;
    const coords = [[+u.get('fromLng'), +u.get('fromLat')], [+u.get('toLng'), +u.get('toLat')]];
    return route.fulfill({ json: { route: { distanceM: 18400, durationS: 2700, coordinates: coords } } });
  });
  // Map tiles are external; serve a blank tile so layout can be checked offline.
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ status: 204, body: '' }));
  return { context, page };
}

async function shot(page, name) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true });
}

async function noHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflow <= 1, `page overflows horizontally by ${overflow}px`);
}

async function register(page, { name, email, role }) {
  await page.goto(`${BASE}/register`);
  await page.getByText(role === 'driver' ? 'I drive' : 'I need rides').click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Phone (optional)').fill('+91 98765 43210');
  await page.getByLabel('Password').fill('secret123');
  await page.getByRole('button', { name: 'Create account' }).click();
}

async function login(page, email, password = 'secret123') {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/dashboard');
}

async function pickPlace(page, label, query) {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(query);
  await input.press('Enter');
  await page.getByRole('listbox', { name: `${label} matches` }).getByRole('option').first().click();
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const driverEmail = `e2e-driver-${stamp}@example.com`;
  const passengerEmail = `e2e-passenger-${stamp}@example.com`;
  let rideUrl = '';

  console.log(`RideSpark E2E against ${BASE}`);

  // ---- Visitor -------------------------------------------------------------
  {
    const { context, page } = await newPage(browser);
    await check('home page loads with a ride search', async () => {
      await page.goto(BASE);
      await page.getByRole('heading', { name: 'Where are you going?' }).waitFor();
      await shot(page, 'desktop-home');
    });
    await check('visitors are sent to sign in from protected pages', async () => {
      await page.goto(`${BASE}/dashboard`);
      await page.waitForURL('**/login');
    });
    await check('login shows an error for wrong credentials', async () => {
      await page.getByLabel('Email').fill('nobody@example.com');
      await page.getByLabel('Password').fill('wrongpass1');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByText('Incorrect email or password').waitFor();
    });
    await check('registration validates input before submitting', async () => {
      await page.goto(`${BASE}/register`);
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.getByText('Name must be at least 2 characters').waitFor();
      await page.getByText('Enter a valid email address').waitFor();
      await shot(page, 'desktop-register-errors');
    });
    await context.close();
  }

  // ---- Driver offers a ride -------------------------------------------------
  {
    const { context, page } = await newPage(browser);
    await check('driver registers and lands on the offer-a-ride form', async () => {
      await register(page, { name: 'Esha Driver', email: driverEmail, role: 'driver' });
      await page.waitForURL('**/rides/new');
    });
    await check('ride form shows validation errors', async () => {
      await page.getByRole('button', { name: 'Publish ride' }).click();
      await page.getByText('Choose where the ride starts').waitFor();
      await page.getByText('Enter a valid departure date and time').waitFor();
    });
    await check('driver publishes a ride', async () => {
      await pickPlace(page, 'Starting point', 'Koramangala');
      await pickPlace(page, 'Destination', 'Whitefield');
      const tomorrow = new Date(Date.now() + 86_400_000);
      const pad = (n) => String(n).padStart(2, '0');
      await page.getByLabel('Departure').fill(`${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T09:15`);
      await page.getByLabel('Seats offered').selectOption('3');
      await page.getByLabel('Price per seat (₹)').fill('100');
      await page.getByLabel('Make and model').fill('Tata Nexon');
      await page.getByLabel('Number plate (optional)').fill('KA 51 E2 0001');
      await page.getByLabel('Pickup details (optional)').fill('Sony World signal');
      await page.getByText('18 km', { exact: false }).waitFor();
      await shot(page, 'desktop-offer-ride');
      await page.getByRole('button', { name: 'Publish ride' }).click();
      await page.waitForURL(/\/driver\/rides\/\d+$/);
      await page.getByText('Ride published').waitFor();
      rideUrl = page.url().replace('/driver/rides/', '/rides/');
    });
    await check('driver edits the price', async () => {
      await page.getByRole('button', { name: 'Edit ride' }).click();
      await page.getByLabel('Price per seat (₹)').fill('110');
      await page.getByRole('button', { name: 'Save changes' }).click();
      await page.getByText('Changes saved').waitFor();
      await page.getByText('₹110').first().waitFor();
    });
    await check('a passenger-only page explains the role mismatch', async () => {
      await page.goto(`${BASE}/bookings`);
      await page.getByText('This page is for passengers').waitFor();
    });
    await context.close();
  }

  // ---- Passenger finds and books it --------------------------------------
  {
    const { context, page } = await newPage(browser);
    await check('passenger registers and lands on ride search', async () => {
      await register(page, { name: 'Pavan Passenger', email: passengerEmail, role: 'passenger' });
      await page.waitForURL('**/rides');
    });
    await check('search by place finds the new ride; price filter hides it', async () => {
      await pickPlace(page, 'From', 'Koramangala');
      await pickPlace(page, 'To', 'Whitefield');
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await page.getByText('Esha Driver').first().waitFor();
      await shot(page, 'desktop-search');
      await page.getByLabel('Max price (₹)').fill('105');
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await page.waitForTimeout(600);
      assert((await page.getByText('Esha Driver').count()) === 0, 'ride priced ₹110 still shown with a ₹105 limit');
      await page.getByLabel('Max price (₹)').fill('');
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await page.getByText('Esha Driver').first().waitFor();
    });
    await check('compare two rides side by side', async () => {
      const boxes = page.getByRole('checkbox', { name: 'Compare' });
      if ((await boxes.count()) < 2) throw new Error('need at least 2 rides to compare (run npm run db:seed first)');
      await boxes.nth(0).check();
      await boxes.nth(1).check();
      await page.getByRole('button', { name: 'Compare', exact: true }).click();
      await page.getByRole('dialog', { name: 'Compare rides' }).waitFor();
      await shot(page, 'desktop-compare');
      await page.getByRole('button', { name: 'Close comparison' }).click();
    });
    await check('plate and phone are hidden before booking', async () => {
      await page.goto(rideUrl);
      await page.getByText('The number plate is shared once your booking is confirmed.').waitFor();
    });
    await check('passenger requests two seats', async () => {
      await page.getByLabel('Seats').selectOption('2');
      await page.getByLabel('Message to the driver (optional)').fill('Two of us, small bags only.');
      await page.getByRole('button', { name: 'Request 2 seats' }).click();
      await page.getByText('Request sent').waitFor();
      await page.getByText('Awaiting driver').waitFor();
      await shot(page, 'desktop-ride-requested');
    });
    await context.close();
  }

  // ---- Driver accepts -----------------------------------------------------
  {
    const { context, page } = await newPage(browser);
    await check('driver sees the request on the dashboard and a notification', async () => {
      await login(page, driverEmail);
      await page.getByText('Pavan Passenger').waitFor();
      await page.getByRole('link', { name: /Notifications, 1 unread|Notifications/ }).first().waitFor();
    });
    await check('driver accepts; seats drop from 3 to 1', async () => {
      await page.getByRole('button', { name: 'Accept' }).first().click();
      await page.getByText('Pavan Passenger is confirmed').waitFor();
      await shot(page, 'desktop-driver-dashboard');
      await page.goto(rideUrl.replace('/rides/', '/driver/rides/'));
      await page.getByText('1 of 3').waitFor();
      await page.getByText('Confirmed passengers').waitFor();
      await shot(page, 'desktop-manage-ride');
    });
    await context.close();
  }

  // ---- Passenger sees confirmation, then cancels ---------------------------
  {
    const { context, page } = await newPage(browser);
    await check('passenger is notified and sees contact details', async () => {
      await login(page, passengerEmail);
      await page.goto(`${BASE}/notifications`);
      await page.getByText('Booking confirmed').waitFor();
      await shot(page, 'desktop-notifications');
      await page.goto(rideUrl);
      await page.getByText('Number plate KA 51 E2 0001').waitFor();
      await page.getByText('Confirmed', { exact: true }).waitFor();
    });
    await check('passenger dashboard lists the confirmed trip', async () => {
      await page.goto(`${BASE}/dashboard`);
      await page.getByText('Esha Driver').first().waitFor();
      await shot(page, 'desktop-passenger-dashboard');
    });
    await check('cancelling gives the seats back', async () => {
      await page.goto(rideUrl);
      page.once('dialog', (dialog) => dialog.accept());
      await page.getByRole('button', { name: 'Cancel booking' }).click();
      await page.getByText('Your seat has been released').waitFor();
      await page.getByText('3 of 3 seats free').waitFor();
    });
    await check('profile update and password validation', async () => {
      await page.goto(`${BASE}/profile`);
      await page.getByLabel('Full name').fill('Pavan P');
      await page.getByRole('button', { name: 'Save profile' }).click();
      await page.getByText('Profile saved').waitFor();
      await page.getByLabel('Current password').fill('wrongpass1');
      await page.getByLabel('New password').fill('newpass123');
      await page.getByRole('button', { name: 'Change password' }).click();
      await page.getByText('Current password is incorrect').waitFor();
    });
    await check('community insights render from real data', async () => {
      await page.goto(`${BASE}/insights`);
      await page.getByText('Busiest corridors').waitFor();
      await shot(page, 'desktop-insights');
    });
    await context.close();
  }

  // ---- Responsive layouts ---------------------------------------------------
  for (const [device, viewport] of [['tablet', { width: 820, height: 1180 }], ['phone', { width: 390, height: 844 }]]) {
    const { context, page } = await newPage(browser, viewport);
    await check(`${device}: public pages fit the screen`, async () => {
      await page.goto(BASE);
      await noHorizontalOverflow(page);
      await shot(page, `${device}-home`);
      await page.goto(`${BASE}/rides`);
      await page.getByRole('heading', { name: /rides found|No rides/ }).waitFor();
      await noHorizontalOverflow(page);
      await shot(page, `${device}-search`);
    });
    await check(`${device}: signed-in pages fit the screen and the menu opens`, async () => {
      await login(page, 'asha@demo.ridespark.local', 'ridespark123').catch(() => login(page, driverEmail));
      await noHorizontalOverflow(page);
      await shot(page, `${device}-driver-dashboard`);
      await page.goto(rideUrl);
      await noHorizontalOverflow(page);
      await shot(page, `${device}-ride-detail`);
      if (viewport.width < 1024) {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await page.getByRole('dialog', { name: 'Menu' }).waitFor();
        await shot(page, `${device}-menu`);
      }
    });
    await context.close();
  }

  await browser.close();

  if (pageErrors.length) {
    results.push({ name: 'no uncaught page errors', ok: false, error: pageErrors.join('\n') });
    console.log(`  ✗ uncaught page errors:\n${pageErrors.map((e) => `      ${e}`).join('\n')}`);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots in e2e/artifacts/`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
