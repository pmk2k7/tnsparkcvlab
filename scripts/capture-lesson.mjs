import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const base = 'http://127.0.0.1:4178/';
const outDir = path.resolve('public/help');
fs.mkdirSync(outDir, { recursive: true });

const IMAGE_W = 675;
const IMAGE_H = 900;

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

/** The picture is letterboxed inside a stage canvas; crop to the picture. */
async function photoClip(page, selector = '.stage-canvas') {
  const canvas = page.locator(selector).first();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('no canvas');
  const bounds = await page.evaluate((sel) => {
    const c = document.querySelector(sel);
    if (!c) return null;
    const off = document.createElement('canvas');
    off.width = c.width;
    off.height = c.height;
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(c, 0, 0);
    const { data } = ctx.getImageData(0, 0, off.width, off.height);
    const r0 = data[0];
    const g0 = data[1];
    const b0 = data[2];
    let minX = off.width;
    let minY = off.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < off.height; y += 1) {
      for (let x = 0; x < off.width; x += 1) {
        const i = (y * off.width + x) * 4;
        const diff =
          Math.abs(data[i] - r0) + Math.abs(data[i + 1] - g0) + Math.abs(data[i + 2] - b0);
        if (diff > 12) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return {
      minX,
      minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      backingWidth: off.width,
    };
  }, selector);
  if (!bounds) throw new Error('could not find picture area');
  const sx = box.width / bounds.backingWidth;
  return {
    x: box.x + bounds.minX * sx,
    y: box.y + bounds.minY * sx,
    width: bounds.width * sx,
    height: bounds.height * sx,
  };
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1500, height: 1500 }, deviceScaleFactor: 2 });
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

// A wider, taller preview gives the help page a crisp, tightly cropped picture
// (the layout, blocks and picture are unchanged - only the preview is bigger).
await page.addStyleTag({
  content:
    '.main { grid-template-columns: minmax(0, 1fr) 820px !important; }' +
    '.preview-pane .stage-wrap { flex: 0 0 780px !important; height: 780px !important; }',
});
await page.waitForTimeout(1500);
await page.locator('button', { hasText: 'Run' }).first().click();
await page.waitForTimeout(2500);

await page.screenshot({ path: path.join(outDir, 'lesson-classical-boxes.png'), clip: await photoClip(page) });
console.log('captured lesson-classical-boxes');

// Method 2: draw a region on the picture and crop to the same area.
const drawToggle = page.locator('button', { hasText: 'Draw on image' }).first();
await drawToggle.click();
await page.waitForTimeout(600);
const canvasBox = await page.locator('.stage-canvas').first().boundingBox();
const photo = await photoClip(page);
if (canvasBox) {
  const x0 = photo.x + photo.width * 0.16;
  const y0 = photo.y + photo.height * 0.12;
  const x1 = photo.x + photo.width * 0.86;
  const y1 = photo.y + photo.height * 0.7;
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

await page.screenshot({ path: path.join(outDir, 'lesson-drawn-region.png'), clip: await photoClip(page) });
console.log('captured lesson-drawn-region');

// Object → Classic palette: capture only the Classic block group.
const objectCat = page.locator('.blocklyToolboxCategory', { hasText: 'Object' }).first();
if (await objectCat.count()) {
  await objectCat.click();
  await page.waitForTimeout(900);
  const flyout = page.locator('.blocklyFlyout').first();
  const fb = await flyout.boundingBox();
  const trainLabel = page.locator('.blocklyFlyoutLabelText', { hasText: 'Train' }).first();
  const trainBox = await trainLabel.boundingBox().catch(() => null);
  if (fb) {
    const bottom = trainBox ? trainBox.y - 14 : fb.y + fb.height * 0.55;
    await page.screenshot({
      path: path.join(outDir, 'lesson-object-flyout.png'),
      clip: { x: fb.x, y: fb.y, width: fb.width, height: Math.max(160, bottom - fb.y) },
    });
    console.log('captured lesson-object-flyout');
  }
}

await browser.close();

// The two box pictures are photos, so store them as JPEG to keep the help
// page light while staying sharp on high-DPI screens.
for (const name of ['lesson-classical-boxes', 'lesson-drawn-region']) {
  const pngPath = path.join(outDir, `${name}.png`);
  const jpgPath = path.join(outDir, `${name}.jpg`);
  const png = fs.readFileSync(pngPath);
  const jpeg = await chromium.launch({ headless: true }).then(async (extra) => {
    const p = await extra.newPage();
    const base64 = await p.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext('2d').drawImage(img, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
    }, `data:image/png;base64,${png.toString('base64')}`);
    await extra.close();
    return Buffer.from(base64, 'base64');
  });
  fs.writeFileSync(jpgPath, jpeg);
  fs.unlinkSync(pngPath);
  console.log('saved', name, `${Math.round(jpeg.length / 1024)}KB`);
}
console.log('done');

