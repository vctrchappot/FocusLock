import { packageClient } from './package-client.mjs';

await packageClient(process.argv.slice(2), { requirePlatform: 'darwin' });
