import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const base = 'http://127.0.0.1:4178/';
const outDir = path.resolve('public/help');
fs.mkdirSync(outDir, { recursive: true });

const project = {
  app: 'tnspark-cvlab',
  version: 1,
  title: 'Classical detection demo',
  blocks: {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'event_when_start',
          id: 'start1',
          x: 40,
          y: 40,
          next: {
            block: {
              type: 'media_load_image',
              id: 'img1',
              next: {
                block: {
                  type: 'spots_find',
                  id: 'find1',
                  fields: { MODE: 'spots', MIN: 0.3, STATE: 'on' },
                },
              },
            },
          },
        },
      ],
    },
  },
  rois: [],
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: 2 });
await context.addInitScript(
  ([data]) => localStorage.setItem('tnspark.cvlab.project.v1', data),
  [JSON.stringify(project)],
);
const page = await context.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message.slice(0, 200)));
await page.goto(base, { waitUntil: 'networkidle', timeout: 90000 });
await page.waitForTimeout(1500);

// Pick a picture through the block's gallery, like a student would.
await page.locator('.blocklyDropdownText', { hasText: 'Choose image' }).first().click();
await page.waitForTimeout(500);
await page.locator('.blocklyMenuItemContent', { hasText: 'Browse' }).first().click();
await page.waitForTimeout(1200);
await page.locator('.cvlab-gallery-item', { hasText: /Leaf 1/i }).first().click();
await page.waitForTimeout(2500);

await page.locator('button', { hasText: 'Run' }).first().click();
await page.waitForTimeout(3500);
const log = await page.evaluate(() => document.body.innerText.match(/Run started[\s\S]{0,200}/)?.[0] ?? '');
console.log('log:', log.replace(/\s+/g, ' ').slice(0, 180));

const stage = page.locator('.stage-wrap').first();
await stage.screenshot({ path: path.join(outDir, 'lesson-classical-boxes.png') });
console.log('captured lesson-classical-boxes');

// Draw-your-own-region method.
const drawToggle = page.locator('button', { hasText: 'Draw on image' }).first();
await drawToggle.click();
await page.waitForTimeout(600);
const canvas = page.locator('.stage-canvas').first();
const box = await canvas.boundingBox();
if (box) {
  const x0 = box.x + box.width * 0.36;
  const y0 = box.y + box.height * 0.22;
  const x1 = box.x + box.width * 0.6;
  const y1 = box.y + box.height * 0.55;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 8 });
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1200);
}

const trackerPanel = drawToggle.locator('xpath=ancestor::div[2]');
await trackerPanel.screenshot({ path: path.join(outDir, 'lesson-draw-toggle.png') });
console.log('captured lesson-draw-toggle');

await stage.screenshot({ path: path.join(outDir, 'lesson-drawn-region.png') });
console.log('captured lesson-drawn-region');

// Object category flyout (Classic + Detect sections).
const objectCat = page.locator('.blocklyToolboxCategory', { hasText: 'Object' }).first();
if (await objectCat.count()) {
  await objectCat.click();
  await page.waitForTimeout(900);
  const pane = page.locator('.workspace-pane');
  const pb = await pane.boundingBox();
  if (pb) {
    await page.screenshot({
      path: path.join(outDir, 'lesson-object-flyout.png'),
      clip: { x: pb.x, y: pb.y, width: Math.min(pb.width, 600), height: pb.height },
    });
    console.log('captured lesson-object-flyout');
  }
}

await browser.close();
console.log('done');
