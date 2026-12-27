// Creates .env from .env.example with a fresh random JWT_SECRET. Never overwrites an existing .env.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) {
  console.log('.env already exists, leaving it alone.');
} else {
  const secret = randomBytes(48).toString('base64url');
  writeFileSync('.env', readFileSync('.env.example', 'utf8').replace(/^JWT_SECRET=$/m, `JWT_SECRET=${secret}`));
  console.log('Created .env with a random JWT_SECRET.');
}
