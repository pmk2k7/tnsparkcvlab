# TN SPARK · CV Lab

A block-based computer vision lab for students. Snap blocks together, press **Run**, and
watch a picture change — no webcam, no installs, no accounts. Everything runs in the browser.

Built from the project blueprint in `computer_vision_lab (1).md`.
<img src="/image.png"></img>

## Features

- **Three-column workspace** — block palette · snap pipeline · preview stage
- **Milk White theme** (`#FAF8F3`) with coloured block categories
- **Scratch 3 style blocks** (Zelos renderer) with notches, tabs and pill fields
- **Events, Control, Media and Image Processing** block categories
- **Webcam-free** — eight built-in sample pictures plus image and video uploads
- **Live pixel inspector** — hover any pixel to read its colour (hex + RGB)
- **Before / After slider** so students see exactly what a pipeline did
- **Runs locally** — autosaves to the browser, exports and imports `.cvlab.json`
- **Shareable** — one click copies a link that recreates the pipeline
- **Offline** — the whole app works with no network once loaded

## Block reference

| Category         | Block                                                                                                                                          | What it does                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Events           | `when ▶ clicked`                                                                                                                               | Starts the pipeline when you press Run                                                                                                   |
| Control          | `wait 1 seconds`                                                                                                                               | Pause for a moment                                                                                                                       |
| Control          | `repeat 10`                                                                                                                                    | Run the body a fixed number of times                                                                                                     |
| Control          | `forever`                                                                                                                                      | Loop until Stop is pressed                                                                                                               |
| Control          | `if` / `if else`                                                                                                                               | Branch on a test                                                                                                                         |
| Control          | `wait until`                                                                                                                                   | Hold until a test is true                                                                                                                |
| Control          | `repeat until`                                                                                                                                 | Loop until a test is true                                                                                                                |
| Control          | `stop all`                                                                                                                                     | Stop the whole pipeline                                                                                                                  |
| Media            | `camera on/off`                                                                                                                                | Turn the live camera on or off. "on" starts a live stream; "off" stops it and clears the preview.                                        |
| Media            | `load image`                                                                                                                                   | Load a sample or uploaded picture                                                                                                        |
| Media            | `camera`                                                                                                                                       | Snapshot from a webcam (simulated if absent). Auto-saves as PNG to your Downloads folder and adds the picture to the Load Image list.    |
| Media            | `video`                                                                                                                                        | Play a video file, frame by frame                                                                                                        |
| Media            | `video camera`                                                                                                                                 | Live stream from a webcam (simulated if absent)                                                                                          |
| Image Processing | `set RGB R G B`                                                                                                                                | Scale the red, green and blue channels                                                                                                   |
| Image Processing | `grayscale`                                                                                                                                    | Convert to grey                                                                                                                          |
| Image Processing | `threshold at n`                                                                                                                               | Black-and-white at a brightness level                                                                                                    |
| Image Processing | `edge detect`                                                                                                                                  | Highlight the outlines                                                                                                                   |
| Image Processing | `Invert`                                                                                                                                       | Flip every colour to its opposite (negative).                                                                                            |
| Image Processing | `make transparent`                                                                                                                             | Make pixels below/above a brightness level transparent.                                                                                  |
| Segmentation     | `chroma key`                                                                                                                                   | Remove pixels matching a colour (green screen).                                                                                          |
| Segmentation     | `blur`                                                                                                                                         | Gaussian or box blur.                                                                                                                    |
| Segmentation     | `erode`                                                                                                                                        | Shrink foreground regions.                                                                                                               |
| Segmentation     | `dilate`                                                                                                                                       | Expand foreground regions.                                                                                                               |
| Segmentation     | `contour detect`                                                                                                                               | Highlight object outlines.                                                                                                               |
| Segmentation     | `alpha`                                                                                                                                        | Set or clear the alpha channel.                                                                                                          |
| Human            | `analyze [pose / hand / face]`                                                                                                                 | Detect a pose (skeleton overlay, PoseNet), a hand (landmark overlay, MediaPipe HandPose) or faces in the current picture / camera frame. |
| Human            | `human [# people / lying down? / hand found? / finger count / hand sign / face count / face x / y / width / height / same face? / face match]` | Read any human result in one block: counts, the fall-alarm `lying down?` check, hand sign, finger count or face box values.              |
| Human            | `point [x / y / detected?] of [Pose · Nose / Hand · Index Tip / Face · Left Eye]`                                                              | Position of any pose, hand or face point — or whether it was detected.                                                                   |
| Human            | `remember face` / `clear remembered face`                                                                                                      | Remember the first detected face for comparison, or forget it.                                                                           |
| Control          | `if <value> else`                                                                                                                              | One block with a do **and** else branch, driven by any reporter / boolean block.                                                         |
| Control          | `condition`                                                                                                                                    | Ready-made condition (image loaded · timer > 3 s · always · never) to plug into `if`, `wait until` or `repeat until`.                    |
| Control          | `wait until <condition>` / `repeat until <condition>`                                                                                          | Pause, or loop, until the connected condition becomes true.                                                                              |
| Control          | `<value> = ≠ > >= < <= <value>`                                                                                                                | Compare two numbers or text values; plug the result into `if`.                                                                           |
| Control          | `and` / `or` / `not`                                                                                                                           | Combine or invert conditions.                                                                                                            |
| Control          | `log value`                                                                                                                                    | Write a reporter value to the Run log.                                                                                                   |
| Show             | `create variable`                                                                                                                              | Create a named user variable (stored with the project).                                                                                  |
| Show             | `set [variable] to <value>`                                                                                                                    | Store a number, text or reporter value in a variable.                                                                                    |
| Show             | `change [variable] by <value>`                                                                                                                 | Add to a variable — useful for counters and scores.                                                                                      |
| Show             | `show <value>`                                                                                                                                 | Show any reporter value as large text on the preview screen.                                                                             |
| Show             | `play alert sound [beep/alarm/success/error] volume [70]`                                                                                      | Play a short synthesised alert sound.                                                                                                    |
| Show             | `draw box x y width height`                                                                                                                    | Draw a rectangle on the preview with a chosen colour and thickness.                                                                      |
| Show             | `draw line x1 y1 x2 y2`                                                                                                                        | Draw a straight line between two points on the preview.                                                                                  |
| Show             | `draw circle x y radius`                                                                                                                       | Draw a circle on the preview.                                                                                                            |
| Show             | `clear drawings`                                                                                                                               | Remove every box, line and circle drawn on the preview.                                                                                  |
| Human            | `show finger count`                                                                                                                            | Show the number of raised fingers on the preview screen.                                                                                 |
| Human            | `play rock paper scissors`                                                                                                                     | Read fist / two fingers / open palm and show the computer's move and the result.                                                         |
| Classify         | `load classifier [URL]`                                                                                                                        | Load a Teachable Machine image-model share link once.                                                                                    |
| Classify         | `classify image threshold [0.70] smooth [5]`                                                                                                   | Classify the current preview frame; low confidence becomes `Unknown` and the label is smoothed across frames.                            |
| Classify         | `class [label / confidence]`                                                                                                                   | Report the winning class name or its confidence (0–1).                                                                                   |
| Object           | `object load [COCO-SSD / Custom TFJS] [URL]`                                                                                                   | Load the built-in COCO-SSD detector or a custom TFJS detector.                                                                           |
| Object           | `detect objects confidence [0.35] boxes [on]`                                                                                                  | Find every object in the current frame, keep detections above the confidence, and show or hide the boxes.                                |
| Object           | `object [count / list / types / label / x / y / width / height / confidence / colour / signal / found?] of [label]`                            | Read any property of the best matching box, or of a chosen class.                                                                        |
| Object           | `crop object [label]`                                                                                                                          | Crop the best matching box so later Model / Image blocks work on it.                                                                     |
| Object           | `find regions [coloured spots / dark areas / bright areas] min size % [0.3] boxes [on]`                                                        | Find brown/yellow leaf spots, or dark/bright regions in any picture (X-ray, MRI, microscopy, photo), and box them.                       |
| Object           | `region [count / area %]`                                                                                                                      | Number of regions found, or how much of the picture (the leaf for coloured spots) they cover.                                            |
| Object           | `track drawn regions labels [on]`                                                                                                              | Follow the regions the student dragged with the mouse (no model), and draw their boxes and names on the preview.                         |
| Object           | `drawn region [count / list / name / id / x / y / width / height / colour / match % / found?] of [any / name or #id]`                          | Read a property of a drawn region, or how many regions exist.                                                                            |

The `condition` reporter offers `image is loaded`, `always`, `never` and `timer > 3 s`. Plug it
— or any Human Body boolean, or the comparison block (`>`, `>=`, `<`, `<=`, `=`, `≠`) — into
the single `if / else`, `wait until` or `repeat until` block. Comparisons accept numbers and
text, so `class [label] = "Pneumonia"` works too.

## Getting started

```bash
npm install
npm run dev
```

Open the printed URL. The lab opens with an empty workspace — drag blocks from the palette
and press **Run** to load a picture.

```bash
npm run build      # type-check and build to dist/
npm run preview    # serve the built app
```

## Testing

```bash
npm test           # vitest — image pipeline + store (unit, node)
npm run test:e2e   # playwright — real browser flows against the production build
npm run lint       # oxlint (typescript / react / a11y rules)
npm run format     # prettier — write formatting
```

`npm run test:e2e` builds the app, starts `vite preview` on port 4174 and runs the
suite in `e2e/`: startup with a clean console, running a shared pipeline, picking a
picture from the Browse gallery, export, share link, and the offline service-worker
shell. On first run `npx playwright install chromium` downloads the browser.

### Error tracking (optional)

Set `VITE_SENTRY_DSN` (see `.env.example`) when building to report uncaught errors
and crashes to Sentry. Without it the app runs with **no telemetry and no outbound
error requests**.

## Deploy

The app is a static site: `npm run build` writes everything to `dist/`.
It can be dropped on **Netlify** (`netlify.toml` is included) or published with the
included **GitHub Actions** workflow.

### GitHub Pages (recommended — camera works)

`.github/workflows/deploy-pages.yml` builds and publishes `dist/` on every push to
`main` or `master`. One-time setup in the repository:

1. Go to **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main` / `master` (or run the workflow manually from the Actions tab).
4. Open the URL shown in the deployment log:

```text
https://YOUR-USERNAME.github.io/YOUR-REPO/
```

GitHub Pages serves this URL over **HTTPS**, which is required by the browser camera
API. Press **Run → camera on → Allow** and the live camera works. A plain `http://`
host or `file://` will not — the app will report “Camera requires HTTPS” and fall back
to the simulated camera.

`vite.config.ts` uses `base: './'`, so assets and the built-in sample images resolve
correctly from a repository subpath such as `/YOUR-REPO/`. Share links use a URL hash
(`#p=...`), so no server-side rewrite is needed. `public/.nojekyll` prevents Jekyll
from stripping dotfiles if you later switch to branch-based Pages publishing.

For a custom domain, add the CNAME in Pages settings, wait for the HTTPS certificate,
then enable **Enforce HTTPS**.

## How it works

- **Editor** — Blockly 13 (Zelos renderer) with a custom `milklab` theme.
- **State** — Blockly owns the block tree; the rest is Zustand plus localStorage.
- **Execution** — a tree interpreter walks the workspace, highlights the running block,
  and emits frames to the preview canvas. `Stop` aborts with an `AbortController`.
- **Image ops** — plain `ImageData` transforms (grayscale, threshold, Sobel / Prewitt /
  Laplacian edges). Applied to images, videos and live camera streams. No OpenCV.js dependency in v1.
- **Sharing** — the pipeline JSON is base64-encoded into the URL hash, so a link
  recreates the project exactly.
- **Persistence** — `localStorage` autosave; export and import `.cvlab.json`.

## Project layout

```
src/
  App.tsx                shell
  components/            Header, WorkspacePane, PreviewPane, RunControls, PixelInspector, RunLog, Toasts
  lib/blocks.ts          block definitions
  lib/theme.ts           Milk White theme and category colours
  lib/toolbox.ts         palette categories
  lib/executor.ts        tree interpreter (control flow, media, image ops, human body)
  lib/imageops.ts        pixel transforms
  lib/humanbody.ts       PoseNet / HandPose models, landmarks and overlays
  lib/stage.ts           canvas buffers (before / after)
  lib/project.ts         serialize, save, export, import, share
  lib/samples.ts         built-in pictures and uploads
  styles/app.css         Milk White design system + Blockly skin
public/samples/          eight offline SVG sample pictures
public/.nojekyll          disables Jekyll for branch-based Pages publishing
.github/workflows/       GitHub Pages deploy workflow
docs/sketches/           interface outline sketches
```

## Interface outline

Hand-drawn blue ballpoint sketches of the interface — the same layout the app implements.

![app shell](docs/sketches/01-shell.svg)

![block anatomy](docs/sketches/02-control-nesting.svg)

![preview panel](docs/sketches/03-preview.svg)

## Notes

- **No accounts** — everything stays in the browser. Uploaded images and videos are kept
  in memory as object URLs; they are not uploaded to a server.
- **No webcam required** — `camera` and `video camera` blocks fall back to a simulated
  capture or stream when `getUserMedia` is unavailable.
- **Offline** — Blockly, the samples and the fonts are all bundled locally.
- **Human Body models** — PoseNet and HandPose (TensorFlow.js) plus the MediaPipe face model
  download weights on first use, so an internet connection is needed the first time
  `analyze [pose / hand / face]` runs; results are then cached by the browser.
- **Classify blocks** — `load classifier` downloads a public Teachable Machine model from its
  share link; an internet connection is needed the first time. Predictions read the current
  preview frame, so pair `classify image` with `show [class label]`. During live video or
  camera the prediction is throttled to keep the stream smooth.
- **Live video actions** — `if`, `set variable`, `play alert sound` and the drawing blocks
  placed after a `video` / `video camera` block run on every frame while the stream plays, so
  an alarm can fire while the camera is still recording. Pose data is refreshed about every
  0.4 s and the same alert block repeats at most every 1.5 s.
- **Object blocks** — the category starts with **Classic**: `find regions` / `region` (colour, dark and
  bright region finding) and `track drawn regions` / `drawn region` (template matching on a box the
  student draws with the mouse). None of these needs a trained model. Then the model tools:
  `object load` with **COCO-SSD** needs internet on first use and knows 80
  everyday classes (person, car, traffic light, dog, ...). A **Custom TFJS** detector can use a
  folder / `model.json` URL plus an optional `metadata.json` containing `labels`, `type`
  (`yolov8` or `yolov5`), `inputSize`, `confidenceThreshold` and `iouThreshold`. The label
  dropdown fills itself from the loaded model and always offers `any`. Detection runs at most
  every 400 ms during live video so the camera stays smooth. Pair `crop object` with the Model
  blocks to classify a detected leaf, lesion or road sign.
- **Drawn regions (no model)** — switch on **Draw on image** under the preview and drag a box
  around any object: a pen, a ball, a leaf, a hand. The app stores the patch and follows it on
  every new frame of a video or camera using template matching, so a model is not needed and
  objects the models have never seen work too. Drag again for more regions; each one keeps its
  own name, its own box colour and a stable id (#1, #2, …). Regions are saved with the project
  and restored on the phone preview.
- **Drawing blocks** — `draw box`, `draw line` and `draw circle` accept any Number reporter in
  their value inputs, so `object x`, `object y`, `object width` and `object height` can be plugged
  straight into `draw box` to outline a detected object in your own colour. On a still image the
  shape is drawn once; during video or camera it is redrawn every frame. `clear drawings` removes
  the overlays, and saved PNGs include them.
