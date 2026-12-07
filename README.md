# TN SPARK · CV Lab

A block-based computer vision lab for students. Snap blocks together, press **Run**, and
watch a picture change — no webcam, no installs, no accounts. Everything runs in the browser.

Built from the project blueprint in `computer_vision_lab (1).md`.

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

| Category | Block | What it does |
|---|---|---|
| Events | `when ▶ clicked` | Starts the pipeline when you press Run |
| Control | `wait 1 seconds` | Pause for a moment |
| Control | `repeat 10` | Run the body a fixed number of times |
| Control | `forever` | Loop until Stop is pressed |
| Control | `if` / `if else` | Branch on a test |
| Control | `wait until` | Hold until a test is true |
| Control | `repeat until` | Loop until a test is true |
| Control | `stop all` | Stop the whole pipeline |
| Media | `camera on/off` | Turn the live camera on or off. "on" starts a live stream; "off" stops it and clears the preview. |
| Media | `load image` | Load a sample or uploaded picture |
| Media | `camera` | Snapshot from a webcam (simulated if absent). Auto-saves as PNG to your Downloads folder and adds the picture to the Load Image list. |
| Media | `video` | Play a video file, frame by frame |
| Media | `video camera` | Live stream from a webcam (simulated if absent) |
| Image Processing | `set RGB R G B` | Scale the red, green and blue channels |
| Image Processing | `grayscale` | Convert to grey |
| Image Processing | `threshold at n` | Black-and-white at a brightness level |
| Image Processing | `edge detect` | Highlight the outlines |
| Image Processing | `Invert` | Flip every colour to its opposite (negative). |
| Image Processing | `make transparent` | Make pixels below/above a brightness level transparent. |
| Segmentation | `chroma key` | Remove pixels matching a colour (green screen). |
| Segmentation | `blur` | Gaussian or box blur. |
| Segmentation | `erode` | Shrink foreground regions. |
| Segmentation | `dilate` | Expand foreground regions. |
| Segmentation | `contour detect` | Highlight object outlines. |
| Segmentation | `alpha` | Set or clear the alpha channel. |
| Human Body | `analyze pose` | Detect human pose and draw a skeleton overlay (PoseNet). |
| Human Body | `# people` | Number of people detected. |
| Human Body | `pose x of` / `pose y of` | Position of a body landmark (nose, wrist, knee, ...). |
| Human Body | `is <landmark> detected?` | Whether a body landmark is visible. |
| Human Body | `analyze hand` | Detect a hand and draw a landmark overlay (MediaPipe HandPose). |
| Human Body | `is hand detected?` | Whether a hand is detected. |
| Human Body | `hand x of` / `hand y of` | Position of a hand landmark. |
| Human Body | `finger count` | Number of fingers held up. |
| Human Body | `hand sign` | Detected gesture (fist, peace, open, ...). |
| Control | `if <value>` / `if <value> else` | Branch using a reporter / boolean block. |
| Control | `log value` | Write a reporter value to the Run log. |
| Display | `show <value>` | Show any reporter value as large text on the preview screen. |
| Display | `draw box x y width height` | Draw a rectangle on the preview with a chosen colour and thickness. |
| Display | `draw line x1 y1 x2 y2` | Draw a straight line between two points on the preview. |
| Display | `draw circle x y radius` | Draw a circle on the preview. |
| Display | `clear drawings` | Remove every box, line and circle drawn on the preview. |
| Human Body | `show finger count` | Show the number of raised fingers on the preview screen. |
| Model | `model load [URL]` | Load a Teachable Machine image-model share link once. |
| Model | `predict from stage` | Classify the current preview frame and cache the result. |
| Model | `model label` | Report the winning class name from the last prediction. |
| Model | `model confidence` | Report the winning class confidence (0–1). |
| Model | `model threshold [0.70]` | Show `Unknown` when confidence is below this value. |
| Model | `model smooth [5]` | Vote across the last N frames so the label stays steady. |
| Object | `object load [COCO-SSD / Custom TFJS] [URL]` | Load the built-in COCO-SSD detector or a custom TFJS detector. |
| Object | `detect objects` | Find every object in the current frame and cache the boxes. |
| Object | `draw boxes on/off` | Show or hide the detection rectangles. |
| Object | `object count [label]` | Number of detected objects with this label (`any` = all). |
| Object | `object x` / `object y` | Left / top edge of the best matching box. |
| Object | `object width` / `object height` | Size of the best matching box. |
| Object | `object confidence [label]` | Confidence of the best matching box (0–1). |
| Object | `object found [label]?` | True when at least one matching object was detected. |
| Object | `crop object [label]` | Crop the best matching box so later Model / Image blocks work on it. |

Conditions inside `if` / `wait until` / `repeat until` are placeholder predicates in v1:
`image is loaded`, `always`, `never`, `timer > 3 s`. For real vision predicates, use the
value-input `if` blocks with a Human Body boolean block plugged in.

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
- **Human Body models** — PoseNet and HandPose (TensorFlow.js) download weights on first
  use, so an internet connection is needed the first time `analyze pose` / `analyze hand`
  runs; results are then cached by the browser.
- **Model blocks** — `model load` downloads a public Teachable Machine model from its
  share link; an internet connection is needed the first time. Predictions read the current
  preview frame, so pair `predict from stage` with `show [model label]`. During live video or
  camera the prediction is throttled to keep the stream smooth.
- **Object blocks** — `object load` with **COCO-SSD** needs internet on first use and knows 80
  everyday classes (person, car, traffic light, dog, ...). A **Custom TFJS** detector can use a
  folder / `model.json` URL plus an optional `metadata.json` containing `labels`, `type`
  (`yolov8` or `yolov5`), `inputSize`, `confidenceThreshold` and `iouThreshold`. The label
  dropdown fills itself from the loaded model and always offers `any`. Detection runs at most
  every 400 ms during live video so the camera stays smooth. Pair `crop object` with the Model
  blocks to classify a detected leaf, lesion or road sign.
- **Drawing blocks** — `draw box`, `draw line` and `draw circle` accept any Number reporter in
  their value inputs, so `object x`, `object y`, `object width` and `object height` can be plugged
  straight into `draw box` to outline a detected object in your own colour. On a still image the
  shape is drawn once; during video or camera it is redrawn every frame. `clear drawings` removes
  the overlays, and saved PNGs include them.
