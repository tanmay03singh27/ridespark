// Runs a project-local PostgreSQL 16 on port 5433, using real server binaries from npm.
// Usage: node scripts/db.mjs start | stop | status
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { arch, platform } from 'node:os';
import path from 'node:path';
import pg from 'pg';

const PORT = 5433;
const DATA = path.resolve('.pgdata');
const LOG = path.join(DATA, 'server.log');
const ADMIN_URL = `postgres://postgres:postgres@localhost:${PORT}/postgres`;

const os = platform() === 'win32' ? 'windows' : platform();
const { initdb, pg_ctl } = await import(`@embedded-postgres/${os}-${arch()}`).catch(() => {
  console.error(`No bundled PostgreSQL for ${os}-${arch()}. Install PostgreSQL 16 and set DATABASE_URL instead.`);
  process.exit(1);
});

function run(command, args, options) {
  const result = spawnSync(command, args, { windowsHide: true, encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  return result;
}

const isRunning = () => existsSync(DATA) && run(pg_ctl, ['status', '-D', DATA]).status === 0;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function initialise() {
  const passwordFile = path.resolve('.pgpass.tmp');
  writeFileSync(passwordFile, 'postgres');
  try {
    const args = ['-D', DATA, '-U', 'postgres', `--pwfile=${passwordFile}`, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C'];
    const result = run(initdb, args);
    if (result.status !== 0) fail(`initdb failed:\n${result.stderr}`);
  } finally {
    rmSync(passwordFile, { force: true });
  }
}

/** True when our server answers, including one started from another copy of this project. */
async function isReachable() {
  const client = new pg.Client({ connectionString: ADMIN_URL, connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    await client.end();
    return true;
  } catch {
    return false;
  }
}

async function start() {
  if (await isReachable()) return console.log(`PostgreSQL is already running on port ${PORT}.`);
  if (!existsSync(path.join(DATA, 'PG_VERSION'))) initialise();
  // stdio must be ignored: the server would otherwise keep our pipes open and this script would hang.
  const args = ['start', '-w', '-D', DATA, '-l', LOG, '-o', `-p ${PORT} -c listen_addresses=localhost`];
  if (run(pg_ctl, args, { stdio: 'ignore' }).status !== 0) {
    fail(`PostgreSQL did not start. Is port ${PORT} in use? See ${LOG}`);
  }
  const client = new pg.Client(ADMIN_URL);
  await client.connect();
  const { rows } = await client.query("SELECT 1 FROM pg_database WHERE datname = 'ridespark'");
  if (!rows.length) await client.query('CREATE DATABASE ridespark');
  const version = (await client.query('SHOW server_version')).rows[0].server_version;
  await client.end();
  console.log(`PostgreSQL ${version} is running on port ${PORT}. Stop it with: npm run db:stop`);
}

function stop() {
  if (!isRunning()) return console.log('PostgreSQL is not running.');
  const result = run(pg_ctl, ['stop', '-w', '-m', 'fast', '-D', DATA], { stdio: 'ignore' });
  if (result.status !== 0) fail(`Could not stop PostgreSQL. See ${LOG}`);
  console.log('PostgreSQL stopped.');
}

const command = process.argv[2];
if (command === 'start') await start();
else if (command === 'pretest') {
  // CI and custom setups provide their own server.
  if (!process.env.TEST_DATABASE_URL) await start();
} else if (command === 'stop') stop();
else if (command === 'status') console.log(isRunning() ? `Running on port ${PORT}.` : 'Not running.');
else fail('Usage: node scripts/db.mjs start | stop | status');
