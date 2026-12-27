import request from 'supertest';
import { expect, it } from 'vitest';
import { createTestApp, offerRide, requestSeats, signUp } from './helpers.ts';

const t = createTestApp();

it('shares phone and plate only between a driver and a confirmed passenger, only while confirmed', async () => {
  const [driver, passenger, stranger] = await Promise.all([
    signUp(t, 'driver'),
    signUp(t, 'passenger'),
    signUp(t, 'passenger'),
  ]);
  const ride = await offerRide(driver.agent);
  const booking = await requestSeats(passenger.agent, ride.id);
  await requestSeats(stranger.agent, ride.id);

  // Every response each person can get about this ride, as raw text.
  const seenBy = async (agent: { get(url: string): request.Test }) => {
    const urls = [`/api/rides/${ride.id}`, '/api/rides/search', '/api/bookings/mine', '/api/dashboards/passenger', '/api/notifications'];
    return (await Promise.all(urls.map(async (url) => (await agent.get(url)).text))).join('\n');
  };
  const driverSees = async () => (await driver.agent.get(`/api/rides/${ride.id}/bookings`).expect(200)).text;
  const driverPhone = driver.user.phone;
  const plate = driver.user.plate!;

  const expectHidden = async () => {
    for (const agent of [passenger.agent, stranger.agent, request(t.app)]) {
      const text = await seenBy(agent);
      expect(text).not.toContain(driverPhone);
      expect(text).not.toContain(plate);
    }
    expect(await driverSees()).not.toContain(passenger.user.phone);
  };

  await expectHidden();

  await driver.agent.post(`/api/bookings/${booking}/accept`).expect(200);
  const passengerView = await passenger.agent.get(`/api/rides/${ride.id}`).expect(200);
  expect(passengerView.body.driverContact).toEqual({ phone: driverPhone, plate });
  expect(await driverSees()).toContain(passenger.user.phone);
  // The other passenger is still pending: nothing in either direction.
  expect(await driverSees()).not.toContain(stranger.user.phone);
  for (const agent of [stranger.agent, request(t.app)]) {
    const text = await seenBy(agent);
    expect(text).not.toContain(driverPhone);
    expect(text).not.toContain(plate);
    expect(text).not.toContain(passenger.user.phone);
  }

  await passenger.agent.post(`/api/bookings/${booking}/cancel`).expect(200);
  await expectHidden();
});
