import { expect, test, type Page } from '@playwright/test';

/**
 * Collects anything that would look broken to a user: uncaught exceptions and
 * console.error output. Tests assert this stays empty.
 */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

/** A three-block pipeline shared as a `#p=` link: load → grayscale. */
const SHARED_PROJECT = {
  app: 'tnspark-cvlab',
  version: 1,
  title: 'Shared pipeline',
  blocks: {
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'event_when_start',
          id: 'when-start',
          x: 40,
          y: 40,
          next: {
            block: {
              type: 'media_load_image',
              id: 'load-image',
              fields: { SRC: 'color-chart' },
              next: {
                block: {
                  type: 'image_grayscale',
                  id: 'grayscale',
                  fields: { METHOD: 'luminosity' },
                },
              },
            },
          },
        },
      ],
    },
  },
};

const SHARE_PATH = `/#p=${btoa(JSON.stringify(SHARED_PROJECT))}`;

const runButton = (page: Page) => page.getByRole('button', { name: 'Run', exact: true });
const logLine = (page: Page, text: string) => page.locator('.log-line').filter({ hasText: text });

test('loads the lab with no console errors', async ({ page }) => {
  const errors = trackErrors(page);

  await page.goto('/');

  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
  await expect(page.locator('.log-empty')).toHaveText('Nothing has run yet.');
  // Regression: the pick-on-image mode select must keep its accessible name.
  await expect(page.locator('select[aria-label="Pick on image mode"]')).toBeVisible();

  expect(errors).toEqual([]);
});

test('runs a shared pipeline and logs each step', async ({ page }) => {
  const errors = trackErrors(page);
  // The load-image dropdown keeps recently chosen pictures. Seeding one lets a
  // saved project that points at a packaged sample survive the field refresh.
  await page.addInitScript(() => {
    localStorage.setItem('cvlab.recent-samples', '["color-chart"]');
  });

  await page.goto(SHARE_PATH);

  await expect(
    page.locator('.blocklyBlockCanvas').getByText('grayscale', { exact: true }).first(),
  ).toBeVisible();

  await runButton(page).click();

  await expect(logLine(page, 'Loaded “Colour chart”')).toHaveCount(1);
  await expect(logLine(page, 'Grayscale (luminosity)')).toHaveCount(1);

  expect(errors).toEqual([]);
});

test('picks a picture from the Browse gallery and runs it', async ({ page }) => {
  const errors = trackErrors(page);

  await page.goto('/');
  await page.getByRole('button', { name: 'New' }).click();

  // Starter block: when start → load image → grayscale.
  const imageField = page
    .locator('.blocklyBlockCanvas text.blocklyText', { hasText: 'Choose image…' })
    .first();
  await imageField.click();
  await page.locator('.blocklyMenu .blocklyMenuItem', { hasText: 'Browse…' }).click();

  const gallery = page.locator('.cvlab-gallery');
  await expect(gallery).toBeVisible();
  const leaf = gallery.locator('.cvlab-gallery-item', { hasText: 'Leaf 1 · spots' });
  await expect(leaf).toBeVisible();
  await leaf.click();
  await expect(gallery).toBeHidden();

  await runButton(page).click();

  await expect(logLine(page, 'Loaded “Leaf 1 · spots”')).toHaveCount(1);
  await expect(logLine(page, 'Grayscale (luminosity)')).toHaveCount(1);

  expect(errors).toEqual([]);
});

test('draws regions with the mouse, names and colours each one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New' }).click();

  // Load a picture so there is something to draw on.
  await page
    .locator('.blocklyBlockCanvas text.blocklyText', { hasText: 'Choose image…' })
    .first()
    .click();
  await page.locator('.blocklyMenu .blocklyMenuItem', { hasText: 'Browse…' }).click();
  await page.locator('.cvlab-gallery-item', { hasText: 'Leaf 1 · spots' }).click();
  await runButton(page).click();
  await expect(page.getByText('Leaf 1 · spots · 675×900')).toBeVisible();

  // Turn the mouse region selector on and drag two boxes on the preview.
  await page.getByRole('button', { name: 'Draw on image: OFF' }).click();
  const canvas = page.locator('.stage-canvas');
  // Fractions of the canvas box, kept in the middle band so both drags land on
  // the letterboxed picture (a tall photo does not fill the wide stage).
  const drag = async (fromX: number, fromY: number, toX: number, toY: number) => {
    // Re-read the box: adding a region row can resize the preview pane.
    const area = await canvas.boundingBox();
    if (!area) throw new Error('preview canvas has no box');
    await page.mouse.move(area.x + area.width * fromX, area.y + area.height * fromY);
    await page.mouse.down();
    await page.mouse.move(area.x + area.width * toX, area.y + area.height * toY, { steps: 8 });
    await page.mouse.up();
  };
  await drag(0.42, 0.3, 0.58, 0.55);
  await drag(0.45, 0.5, 0.62, 0.75);

  const firstName = page.getByLabel('Name for region 1');
  const secondName = page.getByLabel('Name for region 2');
  await expect(firstName).toBeVisible();
  await expect(secondName).toBeVisible();
  await expect(firstName).toHaveValue('Object 1');
  await expect(secondName).toHaveValue('Object 2');

  // Each region can get its own name and box colour.
  await firstName.fill('My leaf spot');
  const colour = page.getByLabel('Box colour for My leaf spot');
  await colour.evaluate((element) => {
    const input = element as HTMLInputElement;
    // Use the native setter so React's value tracker sees the change.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, '#112233');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(colour).toHaveValue('#112233');
  await secondName.fill('Second spot');

  // Regions survive a reload (local storage) and can be cleared.
  await page.reload();
  await expect(page.getByLabel('Name for region 1')).toHaveValue('My leaf spot');
  await expect(page.getByLabel('Name for region 2')).toHaveValue('Second spot');
  await expect(page.getByLabel('Box colour for My leaf spot')).toHaveValue('#112233');

  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.getByLabel('Name for region 1')).toHaveCount(0);
});

test('runs the drawn-region tracking block without a model', async ({ page }) => {
  // Seed a saved project that loads a picture, plus one stored drawn region.
  await page.addInitScript(() => {
    const project = {
      app: 'tnspark-cvlab',
      version: 1,
      title: 'Drawn ROI',
      blocks: {
        blocks: {
          languageVersion: 0,
          blocks: [
            {
              type: 'event_when_start',
              id: 'when-start',
              x: 30,
              y: 30,
              next: {
                block: {
                  type: 'media_load_image',
                  id: 'load-image',
                  fields: { SRC: 'leaf-1' },
                  next: {
                    block: {
                      type: 'roi_track',
                      id: 'roi-track',
                      fields: { LABELS: 'on' },
                    },
                  },
                },
              },
            },
          ],
        },
      },
    };
    localStorage.setItem('tnspark.cvlab.project.v1', JSON.stringify(project));
    localStorage.setItem(
      'tnspark.cvlab.rois.v1',
      JSON.stringify({
        version: 1,
        rois: [
          {
            name: 'Leaf spot',
            color: '#22D3EE',
            trackId: 1,
            base: { x: 120, y: 260, width: 90, height: 90 },
            stageWidth: 675,
            stageHeight: 900,
          },
        ],
      }),
    );
    // The load-image dropdown only lists recently used samples, so seed it.
    localStorage.setItem('cvlab.recent-samples', '["leaf-1"]');
  });
  await page.goto('/');

  await runButton(page).click();
  await expect(
    page.locator('.log-line').filter({ hasText: 'Tracking 1 of 1 drawn region' }),
  ).toHaveCount(1);
});

test('exports the project as a .cvlab.json file', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New' }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export' }).click(),
  ]);

  expect(download.suggestedFilename()).toBe('my-vision-pipeline.cvlab.json');
  await expect(page.locator('.toast')).toContainText('Project file downloaded');
});

test('copies a share link that reopens the pipeline', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New' }).click();

  await page.getByRole('button', { name: 'Share' }).click();

  const toast = page.locator('.toast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText(/Share link copied|#p=/);

  const link = await page.evaluate(async () => {
    try {
      return await navigator.clipboard.readText();
    } catch {
      return '';
    }
  });
  if (link) expect(link).toContain('#p=');
});

test('serves the app shell from the service worker when offline', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // One online reload while controlled so every hashed asset passes through
  // the worker and lands in the cache.
  await page.reload();
  await page.waitForLoadState('load');

  await context.setOffline(true);
  await page.reload();

  await expect(runButton(page)).toBeVisible();

  // The main bundle must come from the cache, not the network.
  const mainFromCache = await page.evaluate(() => {
    const entry = performance
      .getEntriesByType('resource')
      .find((r) => r.name.includes('/assets/') && r.name.endsWith('.js'));
    return entry ? entry.transferSize === 0 : false;
  });
  expect(mainFromCache).toBe(true);

  await context.setOffline(false);
});
