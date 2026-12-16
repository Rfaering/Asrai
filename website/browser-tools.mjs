import { after, before } from 'node:test';
import { once } from 'node:events';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from './preview.mjs';

let server;
export let url, browser;

before(async () => {
  // Exercise the same relative URLs that a repository GitHub Pages site uses.
  ({ server, url } = await preview({ basePath: '/Asrai/' }));
  browser = await chromium.launch();
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server) {
      server.close();
      await once(server, 'close');
    }
  }
});

export async function capture(page, name) {
  const directory = process.env.WEBSITE_SCREENSHOTS;
  if (directory) {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true });
  }
}

// Read the arrow each edge actually references, including the site's CSS.
export async function routeColors(diagram) {
  return diagram.locator('svg').evaluate(svg => {
    const edges = [...svg.querySelectorAll('path[marker-end]')].map(edge => {
      const id = edge.getAttribute('marker-end').match(/^url\(#(.+)\)$/)[1];
      const arrow = document.getElementById(id);
      if (!svg.contains(arrow)) throw new Error('Arrow outside this diagram');
      return [getComputedStyle(edge).stroke, getComputedStyle(arrow.querySelector('path')).fill];
    });
    const ball = svg.querySelector('[data-animation-marker]');
    return { edges, ball: ball ? getComputedStyle(ball).fill : null };
  });
}

export async function controlClock(page) {
  await page.addInitScript(() => {
    let time = 0;
    let id = 0;
    const callbacks = new Map();
    performance.now = () => time;
    window.requestAnimationFrame = next => {
      callbacks.set(++id, next);
      return id;
    };
    window.cancelAnimationFrame = handle => callbacks.delete(handle);
    window.advancePlaybackTo = timestamp => {
      time = timestamp;
      const current = [...callbacks.values()];
      callbacks.clear();
      for (const frame of current) frame(time);
    };
  });
  return ms => page.evaluate(time => window.advancePlaybackTo(time), ms);
}

// Hold or reject a real browser request without changing the shipped engine.
export async function interceptFrame(page, body) {
  await page.route('**/engine/index.mjs', async route => {
    const response = await route.fetch();
    const source = (await response.text()).replace('export async function execute(', 'async function original(');
    await route.fulfill({ response, body: source + '\nexport async function execute(request) { ' + body + '\nreturn original(request); }' });
  });
}
