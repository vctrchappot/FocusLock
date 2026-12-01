import { describe, expect, it } from 'vitest';
import { PolicySchema } from '@focuslock/policy-schema';
import { evaluateBrowserAction, evaluatePermission } from '../src';

const defaults = PolicySchema.parse({ defaultAction: 'deny' }).browser;
const withFullscreen = PolicySchema.parse({ defaultAction: 'deny', browser: { permissions: { allow: ['fullscreen'] } } }).browser;
const withDevTools = PolicySchema.parse({ defaultAction: 'deny', browser: { devTools: true } }).browser;

describe('permissions', () => {
  it.each([
    'camera', 'microphone', 'media', 'geolocation', 'notifications', 'display-capture', 'clipboard-read',
    'clipboard-sanitized-write', 'midi', 'hid', 'usb', 'serial', 'openExternal', 'unknown-future-permission', '',
  ])('denies %s by default', (permission) => {
    expect(evaluatePermission(defaults, permission)).toEqual({ allowed: false, reason: 'not-granted' });
  });

  it('grants only what is listed', () => {
    expect(evaluatePermission(withFullscreen, 'fullscreen').allowed).toBe(true);
    expect(evaluatePermission(withFullscreen, 'pointerLock').allowed).toBe(false);
    expect(evaluatePermission(withFullscreen, 'camera').allowed).toBe(false);
  });
});

describe('browser actions', () => {
  it('denies new windows, downloads, external protocols and extensions', () => {
    for (const action of ['open-window', 'download', 'external-protocol', 'load-extension'] as const) {
      expect(evaluateBrowserAction(withDevTools, action).allowed, action).toBe(false);
    }
  });

  it('follows policy for developer tools, denied by default', () => {
    expect(evaluateBrowserAction(defaults, 'devtools').allowed).toBe(false);
    expect(evaluateBrowserAction(withDevTools, 'devtools').allowed).toBe(true);
  });
});
