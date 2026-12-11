// Build step on Vercel: server first, then the website.
import { execSync } from 'node:child_process';

const run = (command) => execSync(command, { stdio: 'inherit' });

run('npm run build:server');

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.warn('\nWARNING: FIREBASE_SERVICE_ACCOUNT is not set. The website will deploy, but sign-in, wallets and payments will not work.\n');
}

run('npm run build -w apps/web');
