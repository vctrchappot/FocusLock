import { derivePublicKey } from '@focuslock/policy-bundle';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

const envFile = join(dirname(fileURLToPath(import.meta.url)), '../../apps/web/.env.local');

function readEnv(): Record<string, string> {
  return Object.fromEntries(
    readFileSync(envFile, 'utf8')
      .split('\n')
      .map((line) => /^([A-Z0-9_]+)=(.*)$/.exec(line))
      .filter((match): match is RegExpExecArray => match !== null)
      .map((match) => [match[1] ?? '', match[2] ?? '']),
  );
}

export async function backend() {
  const env = readEnv();
  const url = env.SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY;
  const keyId = env.FOCUSLOCK_SIGNING_KEY_ID;
  const privateKey = env.FOCUSLOCK_SIGNING_PRIVATE_KEY;
  if (!url || !anonKey || !keyId || !privateKey) throw new Error('apps/web/.env.local is incomplete. Run `pnpm setup:local`.');
  return { url, anonKey, trustedKeys: [{ keyId, publicKey: await derivePublicKey(privateKey) }] };
}

export const PASSWORD = 'correct horse battery staple';

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;
}

/** Registers a new teacher with a new organisation and returns to the overview. */
export async function registerWithOrganisation(page: Page, email: string, organisation: string): Promise<void> {
  await page.goto('/login?mode=signup');
  await page.getByLabel('E-Mail').fill(email);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel('Name der Organisation').fill(organisation);
  await page.getByRole('button', { name: 'Organisation anlegen' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Creates a workspace from a built-in template and opens its builder. */
export async function createFromTemplate(page: Page, templateName: string): Promise<string> {
  await page.goto('/workspaces/new');
  await page.locator('li', { hasText: templateName }).getByRole('button', { name: 'Verwenden' }).click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}$/);
  return page.url();
}

/** Error banners of the application; Next.js' own route announcer also has role=alert and must be excluded. */
export function alert(page: Page) {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}
