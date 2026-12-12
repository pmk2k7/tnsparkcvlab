# Solution: Auto-show sample images in browse section

## Problem

The `index.json` file in `public/sample_image/` was outdated, only containing `Leaf`, `Rice`, and `xray` folders. New folders added (like `traficsign`) were not appearing in the "Browse..." gallery.

## Solution

Regenerated `public/sample_image/index.json` using the `gen-samples.mjs` script logic. The new index.json includes all folders with images:

- **Leaf** - 36 images
- **Rice** - 4 images
- **traficsign** - 3 images (green.png, red.png, yellow.png) - newly added
- **xray** - 9 images

The empty folders (`helmat`, `humenface`, `objects`) were correctly skipped since they contain no image files.

## How it works

1. **When user clicks "Browse"**: The `openImageGallery()` function in `blocks.ts` loads `sample_image/index.json` and displays all folder groups with their images in the gallery window.

2. **When user adds new folders in future**: Run `scripts/gen-samples.mjs` to regenerate `index.json` from the actual folder structure. New folders with images will automatically appear in the browse section after regeneration.

## No code changes

The `media_load_image` Blockly block and associated code were not modified - the fix was updating the data file (`index.json`) that the existing code already reads.
