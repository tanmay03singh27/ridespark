import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../src/db/pool.ts';
import { app, geo, hoursFromNow, offerRide, PLACES, requestSeat, resetDb, rideBody, signUp } from './helpers.ts';

beforeEach(resetDb);

describe('creating rides', () => {
  it('lets a driver create a ride and computes the road distance server-side', async () => {
    const { agent, user } = await signUp('driver');
    const res = await agent.post('/api/rides').send(rideBody());
    expect(res.status).toBe(201);
    const ride = res.body.ride;
    expect(ride).toMatchObject({ seatsTotal: 3, seatsAvailable: 3, pricePerSeat: 150, status: 'active', vehiclePlate: 'KA 01 AB 1234' });
    expect(ride.driver.id).toBe(user.id);
    expect(ride.distanceM).toBeGreaterThan(10000);
    expect(ride.routeCoordinates).toHaveLength(2);
  });

  it('still saves the ride when the routing service is down (distance unknown)', async () => {
    const { agent } = await signUp('driver');
    geo.failRoutes = true;
    const res = await agent.post('/api/rides').send(rideBody());
    expect(res.status).toBe(201);
    expect(res.body.ride.distanceM).toBeNull();
    expect(res.body.ride.routeCoordinates).toBeNull();
  });

  it('only lets signed-in drivers offer rides', async () => {
    expect((await request(app).post('/api/rides').send(rideBody())).status).toBe(401);
    const { agent } = await signUp('passenger');
    expect((await agent.post('/api/rides').send(rideBody())).status).toBe(403);
  });

  it.each([
    ['departure in the past', { departureAt: hoursFromNow(-1) }, 'departureAt'],
    ['same start and destination', { destination: { ...PLACES.koramangala, label: 'Koramangala again' } }, 'destination'],
    ['zero seats', { seatsTotal: 0 }, 'seatsTotal'],
    ['nine seats', { seatsTotal: 9 }, 'seatsTotal'],
    ['negative price', { pricePerSeat: -5 }, 'pricePerSeat'],
    ['fractional price', { pricePerSeat: 10.5 }, 'pricePerSeat'],
    ['missing vehicle', { vehicleModel: '' }, 'vehicleModel'],
    ['bad coordinates', { origin: { label: 'Nowhere', lat: 200, lng: 0 } }, 'origin.lat'],
    ['bad date string', { departureAt: 'tomorrow at 9' }, 'departureAt'],
  ])('rejects %s', async (_name, overrides, field) => {
    const { agent } = await signUp('driver');
    const res = await agent.post('/api/rides').send(rideBody(overrides));
    expect(res.status).toBe(400);
    expect(res.body.error.fields[field]).toBeDefined();
  });
});

describe('editing and cancelling rides', () => {
  it('lets the owner edit, but not another driver', async () => {
    const owner = await signUp('driver');
    const other = await signUp('driver');
    const ride = await offerRide(owner.agent);

    const edit = await owner.agent.patch(`/api/rides/${ride.id}`).send({ pricePerSeat: 120, seatsTotal: 4, notes: 'AC on' });
    expect(edit.status).toBe(200);
    expect(edit.body.ride).toMatchObject({ pricePerSeat: 120, seatsTotal: 4, seatsAvailable: 4, notes: 'AC on' });

    expect((await other.agent.patch(`/api/rides/${ride.id}`).send({ pricePerSeat: 1 })).status).toBe(403);
    expect((await other.agent.post(`/api/rides/${ride.id}/cancel`).send({})).status).toBe(403);
    expect((await other.agent.get(`/api/rides/${ride.id}/bookings`)).status).toBe(404);
  });

  it('recomputes the route when the destination changes', async () => {
    const { agent } = await signUp('driver');
    const ride = await offerRide(agent);
    const before = geo.routeCalls;
    const res = await agent.patch(`/api/rides/${ride.id}`).send({ destination: PLACES.electronicCity });
    expect(res.status).toBe(200);
    expect(geo.routeCalls).toBe(before + 1);
    expect(res.body.ride.destination.label).toBe(PLACES.electronicCity.label);
  });

  it('keeps seat counts consistent with confirmed bookings', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent, { seatsTotal: 3 });
    const p1 = await signUp('passenger');
    const booking = (await requestSeat(p1.agent, ride.id, 2)).body.booking;
    expect((await driver.agent.post(`/api/bookings/${booking.id}/accept`).send({})).status).toBe(200);

    const tooFew = await driver.agent.patch(`/api/rides/${ride.id}`).send({ seatsTotal: 1 });
    expect(tooFew.status).toBe(409);
    const priceChange = await driver.agent.patch(`/api/rides/${ride.id}`).send({ pricePerSeat: 999 });
    expect(priceChange.status).toBe(409);

    const grow = await driver.agent.patch(`/api/rides/${ride.id}`).send({ seatsTotal: 5 });
    expect(grow.body.ride).toMatchObject({ seatsTotal: 5, seatsAvailable: 3 });
  });

  it('cannot edit a cancelled or departed ride', async () => {
    const { agent } = await signUp('driver');
    const ride = await offerRide(agent);
    expect((await agent.post(`/api/rides/${ride.id}/cancel`).send({})).body.ride.status).toBe('cancelled');
    expect((await agent.patch(`/api/rides/${ride.id}`).send({ notes: 'x' })).status).toBe(409);
    expect((await agent.post(`/api/rides/${ride.id}/cancel`).send({})).status).toBe(409);

    const old = await offerRide(agent);
    await pool.query(`UPDATE rides SET departure_at = now() - interval '1 hour' WHERE id = $1`, [old.id]);
    expect((await agent.patch(`/api/rides/${old.id}`).send({ notes: 'x' })).status).toBe(409);
  });

  it('returns 404 for a ride that does not exist and 400 for a bad id', async () => {
    expect((await request(app).get('/api/rides/999999')).status).toBe(404);
    expect((await request(app).get('/api/rides/abc')).status).toBe(400);
  });
});

describe('searching rides', () => {
  async function seed() {
    const d1 = await signUp('driver');
    const d2 = await signUp('driver');
    const base = { departureAt: hoursFromNow(48) };
    const rides = {
      cheapWhitefield: await offerRide(d1.agent, { ...base, pricePerSeat: 80, seatsTotal: 2 }),
      priceyWhitefield: await offerRide(d2.agent, { ...base, pricePerSeat: 300, seatsTotal: 4, departureAt: hoursFromNow(30) }),
      hsrToEcity: await offerRide(d2.agent, { origin: PLACES.hsrLayout, destination: PLACES.electronicCity, pricePerSeat: 60 }),
      nextWeek: await offerRide(d1.agent, { departureAt: hoursFromNow(24 * 7), pricePerSeat: 100 }),
      cancelled: await offerRide(d1.agent, { pricePerSeat: 50 }),
      departed: await offerRide(d1.agent, { pricePerSeat: 50 }),
    };
    await d1.agent.post(`/api/rides/${rides.cancelled.id}/cancel`).send({});
    await pool.query(`UPDATE rides SET departure_at = now() - interval '2 hours' WHERE id = $1`, [rides.departed.id]);
    return { d1, d2, rides };
  }
  const ids = (res: request.Response) => res.body.items.map((ride: { id: number }) => ride.id);

  it('matches by start and destination coordinates within a radius, hiding cancelled and departed rides', async () => {
    const { rides } = await seed();
    // Searching from Indiranagar (~5 km from Koramangala) to Whitefield.
    const res = await request(app).get('/api/rides').query({
      fromLat: PLACES.indiranagar.lat, fromLng: PLACES.indiranagar.lng, toLat: PLACES.whitefield.lat, toLng: PLACES.whitefield.lng, radiusKm: 8,
    });
    expect(res.status).toBe(200);
    expect(ids(res).sort()).toEqual([rides.cheapWhitefield.id, rides.priceyWhitefield.id, rides.nextWeek.id].sort());
    expect(res.body.items[0].match.pickupKm).toBeGreaterThan(3);
    expect(res.body.items[0].match.pickupKm).toBeLessThan(8);

    const tight = await request(app).get('/api/rides').query({ fromLat: PLACES.indiranagar.lat, fromLng: PLACES.indiranagar.lng, radiusKm: 2 });
    expect(ids(tight)).toEqual([]);
  });

  it('uses a 5 km default radius, so a ride in the opposite direction does not match', async () => {
    const d = await signUp('driver');
    const outbound = await offerRide(d.agent);
    await offerRide(d.agent, { origin: PLACES.whitefield, destination: PLACES.koramangala });
    const res = await request(app).get('/api/rides').query({
      fromLat: PLACES.koramangala.lat, fromLng: PLACES.koramangala.lng, toLat: PLACES.whitefield.lat, toLng: PLACES.whitefield.lng,
    });
    expect(ids(res)).toEqual([outbound.id]);
  });

  it('falls back to text matching on place names', async () => {
    const { rides } = await seed();
    const res = await request(app).get('/api/rides').query({ fromLabel: 'hsr', toLabel: 'electronic' });
    expect(ids(res)).toEqual([rides.hsrToEcity.id]);
    const wildcard = await request(app).get('/api/rides').query({ fromLabel: '%' });
    expect(ids(wildcard)).toEqual([]);
  });

  it('filters by date window, price and seats, and sorts', async () => {
    const { rides } = await seed();
    const today = await request(app).get('/api/rides').query({ departAfter: hoursFromNow(0), departBefore: hoursFromNow(36) });
    expect(ids(today).sort()).toEqual([rides.priceyWhitefield.id, rides.hsrToEcity.id].sort());

    const cheap = await request(app).get('/api/rides').query({ maxPrice: 90, sort: 'price' });
    expect(ids(cheap)).toEqual([rides.hsrToEcity.id, rides.cheapWhitefield.id]);

    const roomy = await request(app).get('/api/rides').query({ minSeats: 4 });
    expect(ids(roomy)).toEqual([rides.priceyWhitefield.id]);

    const byDeparture = await request(app).get('/api/rides');
    expect(byDeparture.body.total).toBe(4);
    const times = byDeparture.body.items.map((ride: { departureAt: string }) => ride.departureAt);
    expect([...times].sort()).toEqual(times);
  });

  it('paginates and validates query parameters', async () => {
    await seed();
    const page = await request(app).get('/api/rides').query({ limit: 2, offset: 2 });
    expect(page.body.items).toHaveLength(2);
    expect(page.body.total).toBe(4);
    expect((await request(app).get('/api/rides').query({ maxPrice: -1 })).status).toBe(400);
    expect((await request(app).get('/api/rides').query({ sort: 'random' })).status).toBe(400);
  });

  it('hides full rides and the searching driver\'s own rides', async () => {
    const { d1, rides } = await seed();
    const p = await signUp('passenger');
    const b = (await requestSeat(p.agent, rides.cheapWhitefield.id, 2)).body.booking;
    await d1.agent.post(`/api/bookings/${b.id}/accept`).send({});
    const all = await request(app).get('/api/rides');
    expect(ids(all)).not.toContain(rides.cheapWhitefield.id);

    const asD1 = await d1.agent.get('/api/rides');
    expect(ids(asD1).sort()).toEqual([rides.priceyWhitefield.id, rides.hsrToEcity.id].sort());
  });

  it('records anonymous search events for insights', async () => {
    await request(app).get('/api/rides').query({ fromLabel: 'Mysuru', toLabel: 'Ooty' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const { rows } = await pool.query('SELECT * FROM search_events');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ origin_label: 'Mysuru', dest_label: 'Ooty', result_count: 0 });
    expect(Object.keys(rows[0])).not.toContain('user_id');
  });
});

describe('ride privacy', () => {
  it('shows the driver phone and number plate only to the driver and confirmed passengers', async () => {
    const driver = await signUp('driver');
    const ride = await offerRide(driver.agent);
    const pending = await signUp('passenger');
    const confirmed = await signUp('passenger');
    await requestSeat(pending.agent, ride.id);
    const b = (await requestSeat(confirmed.agent, ride.id)).body.booking;
    await driver.agent.post(`/api/bookings/${b.id}/accept`).send({});

    const anon = (await request(app).get(`/api/rides/${ride.id}`)).body.ride;
    expect(anon.vehiclePlate).toBeUndefined();
    expect(anon.driver.phone).toBeUndefined();
    const asPending = (await pending.agent.get(`/api/rides/${ride.id}`)).body.ride;
    expect(asPending.vehiclePlate).toBeUndefined();
    expect(asPending.myBooking.status).toBe('pending');
    const asConfirmed = (await confirmed.agent.get(`/api/rides/${ride.id}`)).body.ride;
    expect(asConfirmed.vehiclePlate).toBe('KA 01 AB 1234');
    expect(asConfirmed.driver.phone).toBe(driver.user.phone);
  });
});

describe('validation messages', () => {
  it('explains a missing price in plain words', async () => {
    const { agent } = await signUp('driver');
    const res = await agent.post('/api/rides').send(rideBody({ pricePerSeat: null }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.pricePerSeat).toBe('Enter a price per seat (0 for free)');
  });
});
