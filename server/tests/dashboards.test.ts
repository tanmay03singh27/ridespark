import request from 'supertest';
import { expect, it } from 'vitest';
import { createTestApp, makeDeparted, offerRide, requestSeats, signUp } from './helpers.ts';

const t = createTestApp();

it('starts at zero and requires sign-in', async () => {
  const { agent } = await signUp(t, 'driver');
  expect((await agent.get('/api/dashboards/driver').expect(200)).body).toEqual({
    upcomingRides: 0,
    seatsOffered: 0,
    seatsConfirmed: 0,
    pendingRequests: 0,
    agreedTotal: 0,
    nextRides: [],
  });
  expect((await agent.get('/api/dashboards/passenger').expect(200)).body).toMatchObject({ completedTrips: 0, nextTrips: [] });
  await request(t.app).get('/api/dashboards/driver').expect(401);
  await request(t.app).get('/api/dashboards/passenger').expect(401);
});

it('counts exactly what happened', async () => {
  const [{ agent: driver }, { agent: passenger }, { agent: other }] = await Promise.all([
    signUp(t, 'driver'),
    signUp(t, 'passenger'),
    signUp(t, 'passenger'),
  ]);
  const accept = (id: string) => driver.post(`/api/bookings/${id}/accept`).expect(200);

  // Upcoming: 2 of 3 seats confirmed at 60, plus one pending request.
  const upcoming = await offerRide(driver, { price: 60 });
  await accept(await requestSeats(passenger, upcoming.id, 2));
  await requestSeats(other, upcoming.id);
  // Completed: 1 of 4 seats at 100, 12.5 km.
  const past = await offerRide(driver, { price: 100, seatsTotal: 4 });
  await accept(await requestSeats(passenger, past.id));
  await makeDeparted(t, past.id);
  // Completed, distance unknown, free.
  t.geo.down = true;
  const unknown = await offerRide(driver, { price: 0 });
  t.geo.down = false;
  await accept(await requestSeats(passenger, unknown.id));
  await makeDeparted(t, unknown.id);
  // Cancelled rides count for nothing.
  const cancelled = await offerRide(driver, { price: 500 });
  await accept(await requestSeats(passenger, cancelled.id));
  await driver.post(`/api/rides/${cancelled.id}/cancel`).expect(200);

  const driverView = (await driver.get('/api/dashboards/driver').expect(200)).body;
  expect(driverView).toMatchObject({
    upcomingRides: 1,
    seatsOffered: 3,
    seatsConfirmed: 2,
    pendingRequests: 1,
    agreedTotal: 220,
  });
  expect(driverView.nextRides.map((r: { id: string }) => r.id)).toEqual([upcoming.id]);

  const passengerView = (await passenger.get('/api/dashboards/passenger').expect(200)).body;
  expect(passengerView).toMatchObject({
    upcomingTrips: 1,
    pendingRequests: 0,
    completedTrips: 2,
    agreedTotal: 220,
    distanceKm: 12.5,
    tripsWithUnknownDistance: 1,
  });
  expect(passengerView.nextTrips).toHaveLength(1);
  expect((await other.get('/api/dashboards/passenger').expect(200)).body).toMatchObject({ pendingRequests: 1, upcomingTrips: 0 });
});
