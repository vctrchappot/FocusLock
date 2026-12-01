import { PolicySchema } from '@focuslock/policy-schema';
import { describe, expect, it } from 'vitest';
import { evaluatePageDependencies, extractHtmlDependencies } from '../src/dependencies';

describe('extractHtmlDependencies', () => {
  it('extracts images, srcset, stylesheets, scripts, icons, iframes, media, and CSS urls', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <link rel="stylesheet" href="https://cdn.example.org/app.css?a=1&amp;b=2">
          <link rel="canonical" href="https://ignored-canonical.example.org/page">
          <link rel="alternate" href="https://ignored-alt.example.org/en">
          <link rel="icon" href="/favicon.ico">
          <link rel="preload" as="font" href="https://fonts.example.org/inter.woff2">
          <script src="https://scripts.example.org/bundle.js"></script>
          <style>
            @import url("https://styles.example.org/theme.css");
            body { background: url(https://img.example.org/bg.png); }
            @font-face { src: url("https://fonts.example.org/custom.woff2"); }
          </style>
        </head>
        <body>
          <!-- <img src="https://commented.example.org/no.png"> -->
          <img src="https://upload.example.org/a.jpg" srcset="https://thumb.example.org/w_200,h_100/a.jpg 1x, https://thumb.example.org/b.jpg 2x">
          <iframe src="https://embed.example.org/player"></iframe>
          <video poster="https://media.example.org/poster.jpg" src="https://media.example.org/clip.mp4"></video>
          <script>const html = '<img src="https://inside-script.example.org/x.png">';</script>
          <div style="background-image: url('https://inline.example.org/tile.svg')"></div>
        </body>
      </html>
    `;

    const deps = extractHtmlDependencies(html, 'https://de.wikipedia.org/wiki/Test');
    expect(deps).toEqual([
      { url: 'https://cdn.example.org/app.css?a=1&b=2', resourceType: 'stylesheet' },
      { url: 'https://de.wikipedia.org/favicon.ico', resourceType: 'image' },
      { url: 'https://fonts.example.org/inter.woff2', resourceType: 'font' },
      { url: 'https://scripts.example.org/bundle.js', resourceType: 'script' },
      { url: 'https://upload.example.org/a.jpg', resourceType: 'image' },
      { url: 'https://thumb.example.org/w_200,h_100/a.jpg', resourceType: 'image' },
      { url: 'https://thumb.example.org/b.jpg', resourceType: 'image' },
      { url: 'https://embed.example.org/player', resourceType: 'subFrame' },
      { url: 'https://media.example.org/clip.mp4', resourceType: 'media' },
      { url: 'https://media.example.org/poster.jpg', resourceType: 'image' },
      { url: 'https://inline.example.org/tile.svg', resourceType: 'image' },
      { url: 'https://styles.example.org/theme.css', resourceType: 'stylesheet' },
      { url: 'https://img.example.org/bg.png', resourceType: 'image' },
      { url: 'https://fonts.example.org/custom.woff2', resourceType: 'font' },
    ]);
  });

  it('respects <base href> when resolving relative URLs', () => {
    const html = '<head><base href="https://static.example.org/assets/"></head><img src="hero.png">';
    const deps = extractHtmlDependencies(html, 'https://site.example.org/page');
    expect(deps).toEqual([{ url: 'https://static.example.org/assets/hero.png', resourceType: 'image' }]);
  });
});

describe('evaluatePageDependencies', () => {
  it('classifies blocked redirects, blocked subresources, explicit denies, and allowed hosts', () => {
    const policy = PolicySchema.parse({
      defaultAction: 'deny',
      network: {
        navigation: [{ effect: 'allow', origin: 'https://source.example.org' }],
        resources: [
          { effect: 'allow', origin: 'https://source.example.org' },
          { effect: 'deny', origin: 'https://tracker.example.org' },
        ],
      },
    });

    const report = evaluatePageDependencies(policy, {
      startUrl: 'https://source.example.org/start',
      finalUrl: 'https://www.source.example.org/start',
      redirectHops: ['https://www.source.example.org/start'],
      html: `
        <img src="https://source.example.org/logo.png">
        <img src="data:image/png;base64,AAAA">
        <img src="https://cdn.example.org/photo.jpg">
        <link rel="stylesheet" href="https://cdn.example.org/style.css">
        <script src="https://tracker.example.org/beacon.js"></script>
        <iframe src="https://source.example.org/frame"></iframe>
      `,
    });

    expect(report.dependencies).toEqual([
      {
        origin: 'https://www.source.example.org',
        isHttpOrigin: true,
        kind: 'navigation',
        allowed: false,
        reason: 'no-matching-rule',
        resourceTypes: ['mainFrame'],
        count: 1,
        examples: ['https://www.source.example.org/start'],
      },
      {
        origin: 'https://cdn.example.org',
        isHttpOrigin: true,
        kind: 'resource',
        allowed: false,
        reason: 'no-matching-rule',
        resourceTypes: ['image', 'stylesheet'],
        count: 2,
        examples: ['https://cdn.example.org/photo.jpg', 'https://cdn.example.org/style.css'],
      },
      {
        origin: 'https://source.example.org',
        isHttpOrigin: true,
        kind: 'resource',
        allowed: false,
        reason: 'no-matching-rule',
        resourceTypes: ['subFrame'],
        count: 1,
        examples: ['https://source.example.org/frame'],
      },
      {
        origin: 'https://tracker.example.org',
        isHttpOrigin: true,
        kind: 'resource',
        allowed: false,
        reason: 'denied-by-rule',
        resourceTypes: ['script'],
        count: 1,
        examples: ['https://tracker.example.org/beacon.js'],
      },
      {
        origin: 'https://source.example.org',
        isHttpOrigin: true,
        kind: 'resource',
        allowed: true,
        reason: 'allowed-by-rule',
        resourceTypes: ['image'],
        count: 1,
        examples: ['https://source.example.org/logo.png'],
      },
    ]);
  });
});
