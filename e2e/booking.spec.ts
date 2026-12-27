import { expect, type Page, test } from '@playwright/test';
import { blockTiles, uniqueEmail } from './helpers.ts';

async function signUp(page: Page, name: string, driver: boolean) {
  await page.goto('/signup');
  await page.getByLabel('Email').fill(uniqueEmail(driver ? 'driver' : 'passenger'));
  await page.getByLabel('Password').fill('a long enough password');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Phone').fill(driver ? '+91 90000 11111' : '+91 90000 22222');
  if (driver) {
    await page.getByLabel('I want to').selectOption('driver');
    await page.getByLabel('Vehicle').fill('Blue hatchback');
    await page.getByLabel('Number plate').fill('TN 01 AB 1234');
  }
  await page.getByRole('button', { name: 'Create account' }).click();
}

/** Looks a place up with the Enter key and picks the first result. */
async function pickPlace(page: Page, label: string, query: string) {
  const input = page.getByRole('textbox', { name: label, exact: true });
  await input.fill(query);
  await input.press('Enter');
  await page.getByRole('list', { name: `Results for ${label}` }).getByRole('button').first().click();
}

test('sign up, offer, find, request, accept, cancel', async ({ browser }) => {
  const driver = await (await browser.newContext()).newPage();
  const passenger = await (await browser.newContext()).newPage();
  await Promise.all([blockTiles(driver), blockTiles(passenger)]);

  await signUp(driver, 'Dana Driver', true);
  await expect(driver.getByRole('heading', { name: 'Offer a ride' })).toBeVisible();

  // An incomplete form explains itself and sends nothing.
  await driver.getByRole('button', { name: 'Post ride' }).click();
  await expect(driver.getByText('Choose a date and time')).toBeVisible();

  await pickPlace(driver, 'Start', 'Tambaram');
  await pickPlace(driver, 'Destination', 'Guindy');
  const departure = new Date(Date.now() + 26 * 3_600_000);
  const local = new Date(departure.getTime() - departure.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await driver.getByLabel('Departure').fill(local);
  await driver.getByLabel('Seats offered').fill('2');
  await driver.getByLabel('Price per seat').fill('75');
  await driver.getByRole('button', { name: 'Post ride' }).click();
  await expect(driver.getByRole('heading', { name: 'Tambaram to Guindy' })).toBeVisible();
  await expect(driver.getByText('18.2 km, about 35 min')).toBeVisible();
  const rideUrl = new URL(driver.url()).pathname;

  await signUp(passenger, 'Pat Passenger', false);
  await expect(passenger.getByRole('heading', { name: 'Find a ride' })).toBeVisible();
  await pickPlace(passenger, 'From', 'Tambaram');
  await pickPlace(passenger, 'To', 'Guindy');
  await passenger.getByLabel('Date').fill(local.slice(0, 10));
  await passenger.getByLabel('Max price').fill('80');
  await passenger.getByRole('button', { name: 'Search rides' }).click();
  await passenger.locator(`a[href="${rideUrl}"]`).click();

  await passenger.getByLabel('Seats').selectOption('2');
  await passenger.getByLabel('Message to the driver').fill('Two of us');
  await passenger.getByRole('button', { name: 'Send request' }).click();
  await expect(passenger.getByText('Waiting for driver')).toBeVisible();
  // Pending: no seat is held and no contact details are shown.
  await expect(passenger.getByText('2 seats left of 2')).toBeVisible();
  await expect(passenger.getByText('TN 01 AB 1234')).toHaveCount(0);

  await driver.goto('/my/rides');
  await expect(driver.getByRole('link', { name: 'Notifications, 1 unread' })).toBeVisible();
  await expect(driver.getByText('“Two of us”')).toBeVisible();
  await expect(driver.getByText('+91 90000 22222')).toHaveCount(0);
  await driver.getByRole('button', { name: 'Accept Pat Passenger' }).click();
  await expect(driver.getByText('0 seats left of 2')).toBeVisible();
  await driver.locator('summary').click();
  await expect(driver.getByText('+91 90000 22222')).toBeVisible();

  await passenger.goto('/my/bookings');
  await expect(passenger.getByText('Confirmed', { exact: true })).toBeVisible();
  await expect(passenger.getByText('TN 01 AB 1234')).toBeVisible();
  await passenger.getByRole('button', { name: 'Cancel booking' }).click();
  await passenger.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
  await expect(passenger.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(passenger.getByText('TN 01 AB 1234')).toHaveCount(0);

  await driver.goto(rideUrl);
  await expect(driver.getByText('2 seats left of 2')).toBeVisible();
  await driver.goto('/notifications');
  await expect(driver.getByText('Confirmed passenger cancelled')).toBeVisible();
});
