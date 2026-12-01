import { verifyClient } from './verify-client.mjs';

await verifyClient(process.argv.slice(2), { requirePlatform: 'darwin' });
