import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const base = 'http://127.0.0.1:4175/';
const outDir = path.resolve('public/help');
fs.mkdirSync(outDir, { recursive: true });

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('Server not ready: ' + url);
}

const categoryMap = [
  { index: 0, name: 'events' },
  { index: 1, name: 'control' },
  { index: 2, name: 'show' },
  { index: 3, name: 'media' },
  { index: 4, name: 'image' },
  { index: 5, name: 'segmentation' },
  { index: 6, name: 'human' },
  { index: 7, name: 'sat' },
  { index: 8, name: 'classify' },
  { index: 9, name: 'object' },
];

await waitForServer(base);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
const page = await context.newPage();
await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);

// Dismiss any overlays if present
try { await page.keyboard.press('Escape'); } catch {}

// Full app overview
await page.screenshot({ path: path.join(outDir, 'app-overview.png'), fullPage: false });
console.log('captured app-overview');

// Crop workspace+toolbox area for a nicer overview
const main = page.locator('.main');
if (await main.count()) {
  await main.screenshot({ path: path.join(outDir, 'app-workspace.png') });
  console.log('captured app-workspace');
}

// capture each category flyout
for (const cat of categoryMap) {
  try {
    const categories = page.locator('.blocklyToolboxCategory');
    const count = await categories.count();
    if (cat.index >= count) { console.log('skip', cat.name, 'count', count); continue; }
    await categories.nth(cat.index).click();
    await page.waitForTimeout(400);

    // Screenshot the flyout + a bit of workspace context
    const flyout = page.locator('.blocklyFlyout');
    const toolbox = page.locator('.blocklyToolboxDiv, .blocklyToolbox');
    // Try to capture the workspace pane area which includes flyout
    const pane = page.locator('.workspace-pane');
    if (await pane.count()) {
      // Take screenshot of left portion (toolbox + flyout) by clipping
      const box = await pane.boundingBox();
      if (box) {
        // width enough to show flyout content
        const clip = { x: box.x, y: box.y, width: Math.min(box.width, 720), height: box.height };
        await page.screenshot({ path: path.join(outDir, `cat-${cat.name}.png`), clip });
        console.log('captured', cat.name);
      }
    } else {
      await page.screenshot({ path: path.join(outDir, `cat-${cat.name}.png`) });
      console.log('captured fallback', cat.name);
    }
  } catch (e) {
    console.error('error', cat.name, e.message);
  }
}

await browser.close();
console.log('done');
