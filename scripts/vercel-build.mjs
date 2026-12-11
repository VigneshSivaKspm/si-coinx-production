// Build step on Vercel: server first, then the database tables, then the website.
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });

run('npm run build:server');

if (!process.env.DATABASE_URL) {
  console.warn('\nWARNING: DATABASE_URL is not set. The website will deploy, but sign-in, wallets and payments will not work.\n');
} else if (process.env.VERCEL_ENV === 'preview') {
  console.log('Preview build: leaving the database schema untouched.');
} else {
  // Creates or updates tables. It stops with an error instead of deleting any data.
  run('npm run db:push');
}

run('npm run build -w apps/web');
