import { useEffect, useRef } from 'react';
import { publicAsset } from '../lib/assets';
import { useLab } from '../lib/store';

type BlockInfo = { name: string; use: string };
type Category = {
  id: string;
  title: string;
  color: string;
  image: string;
  imageAlt: string;
  description: string;
  blocks: BlockInfo[];
};

const CATEGORIES: Category[] = [
  {
    id: 'events',
    title: 'Events',
    color: '#FFBF00',
    image: publicAsset('help/cat-events.png'),
    imageAlt: 'Events blocks',
    description: 'Start your program. Every pipeline begins with an Events block.',
    blocks: [
      { name: 'when ▶ clicked', use: 'Runs the blocks underneath it when you press the Run button. This is the starting hat for your pipeline.' },
    ],
  },
  {
    id: 'control',
    title: 'Control',
    color: '#FFAB19',
    image: publicAsset('help/cat-control.png'),
    imageAlt: 'Control blocks',
    description: 'Decide when and how many times blocks run. Use these to loop, wait, compare values, and stop.',
    blocks: [
      { name: 'wait (seconds)', use: 'Pauses the pipeline for the number of seconds you choose.' },
      { name: 'repeat (times)', use: 'Runs the blocks inside it a fixed number of times.' },
      { name: 'forever', use: 'Keeps running the blocks inside until you press Stop. Great for live camera or video.' },
      { name: 'if / do / else (condition)', use: 'Checks a condition. Runs the top blocks when true, otherwise runs the else blocks.' },
      { name: 'wait until (condition)', use: 'Pauses here until the connected condition becomes true.' },
      { name: 'repeat until (condition)', use: 'Keeps looping until the connected condition becomes true.' },
      { name: 'condition', use: 'A ready-made condition you can plug in (image is loaded, timer > 3 s, always, never).' },
      { name: 'compare ( =  ≠  >  <  >=  <= )', use: 'Compares two values or numbers. Connect its result to an if / wait until block.' },
      { name: 'and', use: 'True only when both connected conditions are true. Nest it to check more conditions.' },
      { name: 'or', use: 'True when any one connected condition is true.' },
      { name: 'not', use: 'Flips a condition: true becomes false, false becomes true.' },
      { name: 'log value', use: 'Writes the connected value to the Run log so you can see it while testing.' },
      { name: 'stop all', use: 'Stops the whole pipeline immediately.' },
    ],
  },
  {
    id: 'show',
    title: 'Show (Display)',
    color: '#9966FF',
    image: publicAsset('help/cat-show.png'),
    imageAlt: 'Show blocks',
    description: 'Show text, values, measurements, drawings, and sounds on the preview. This category also includes Variables tools.',
    blocks: [
      { name: 'Variables (Make a Variable / set / change / my variable)', use: 'Create and use variables to store numbers or values. Use "set" to assign, "change" to add/subtract, and the variable reporter to read it.' },
      { name: 'show value', use: 'Displays a value or text on the preview screen. Click + to add more items.' },
      { name: 'measure (distance / angle / circle area)', use: 'Measures distance, angle, or circle area using points you give it and shows the result on the preview.' },
      { name: 'track distance', use: 'Measures and shows distance between tracked/detected objects on the preview.' },
      { name: 'text ("...")', use: 'A text piece you can type and join with values to show messages.' },
      { name: 'play alert sound', use: 'Plays an alert sound. Useful for alarms (for example, when a person is detected).' },
      { name: 'draw box', use: 'Draws a colored box on the preview using x, y, width, height.' },
      { name: 'draw line', use: 'Draws a straight line between two points on the preview.' },
      { name: 'draw circle', use: 'Draws a circle on the preview at x, y with a radius you choose.' },
      { name: 'clear drawings', use: 'Removes boxes, lines, and circles drawn on the preview.' },
    ],
  },
  {
    id: 'media',
    title: 'Media',
    color: '#59C059',
    image: publicAsset('help/cat-media.png'),
    imageAlt: 'Media blocks',
    description: 'Bring an image, video, or camera feed into the preview. These are usually the first blocks after Events.',
    blocks: [
      { name: 'camera on / off', use: 'Turns the camera on to capture a photo, or off to clear the preview.' },
      { name: 'load image', use: 'Loads a picture from the gallery or from your computer (use Browse… to pick a file).' },
      { name: 'camera (snapshot / auto)', use: 'Takes one photo from the webcam. If no webcam is available, a simulated capture is used.' },
      { name: 'video (at fps)', use: 'Plays a video file and sends each frame to the preview at the chosen frame rate.' },
      { name: 'video camera (live / simulate, at fps)', use: 'Streams live frames from the webcam. Falls back to simulation if needed.' },
    ],
  },
  {
    id: 'image',
    title: 'Image Processing',
    color: '#4C97FF',
    image: publicAsset('help/cat-image.png'),
    imageAlt: 'Image Processing blocks',
    description: 'Change how the image looks: adjust colors, contrast, edges, and transparency.',
    blocks: [
      { name: 'set RGB (R, G, B)', use: 'Scales red, green, and blue channels. 100% keeps the original color.' },
      { name: 'brightness / contrast', use: 'Makes the image brighter/darker and adjusts contrast.' },
      { name: 'HSV adjust (H, S, V)', use: 'Adjusts hue, saturation, and value (brightness) in HSV color space.' },
      { name: 'LAB adjust (L, A, B)', use: 'Adjusts lightness and color axes in LAB color space for fine color control.' },
      { name: 'false color (R<- G<- B<-)', use: 'Maps source channels to RGB for false-color / band visualization.' },
      { name: 'compare before/after (split %)', use: 'Shows the original image on one side and the processed image on the other.' },
      { name: 'profile line (x1,y1,x2,y2)', use: 'Draws a line and shows a luminance intensity profile along it.' },
      { name: 'grayscale', use: 'Converts the picture to shades of grey (luma/average/lightness options).' },
      { name: 'histogram (equalize / show)', use: 'Improves contrast by equalizing the histogram, or shows a histogram overlay.' },
      { name: 'threshold (level)', use: 'Turns the picture into black and white based on a brightness level.' },
      { name: 'edge detect (canny/sobel)', use: 'Finds edges in the image. Useful for outlines and shape detection.' },
      { name: 'invert', use: 'Flips every color to its opposite (negative image).' },
      { name: 'make transparent (below/above level)', use: 'Makes pixels transparent based on a brightness level.' },
    ],
  },
  {
    id: 'segmentation',
    title: 'Segmentation',
    color: '#0FBD8C',
    image: publicAsset('help/cat-segmentation.png'),
    imageAlt: 'Segmentation blocks',
    description: 'Separate objects from the background using color, blur, and mask tools.',
    blocks: [
      { name: 'chroma key (R,G,B,tolerance)', use: 'Removes pixels close to a chosen color (like a green screen).' },
      { name: 'color mask (color, tolerance)', use: 'Keeps only pixels matching the selected color; others become transparent.' },
      { name: 'blur (box/gaussian, size)', use: 'Softens the image to reduce noise.' },
      { name: 'erode (iters, size)', use: 'Shrinks foreground regions to remove small noise.' },
      { name: 'dilate (iters, size)', use: 'Expands foreground regions to fill small gaps.' },
      { name: 'morphology (open/close)', use: 'Open removes noise; Close fills gaps (combine erode/dilate automatically).' },
      { name: 'remove small regions (min area %)', use: 'Removes tiny blobs smaller than the chosen area percent.' },
      { name: 'contour detect (min area)', use: 'Draws outlines around foreground objects.' },
      { name: 'alpha (set/clear, value)', use: 'Sets or clears the transparency (alpha) channel.' },
    ],
  },
  {
    id: 'human',
    title: 'Human',
    color: '#F97316',
    image: publicAsset('help/cat-human.png'),
    imageAlt: 'Human blocks',
    description: 'Detect people, hands, and faces. Read body points and build interactive activities.',
    blocks: [
      { name: 'analyze (pose / hand / face)', use: 'Analyzes the current image or camera frame to detect a pose, hand, or face.' },
      { name: 'human (value)', use: 'Reads a result such as # people, lying down?, hand found?, finger count, hand sign, face count/box, same face?, face match.' },
      { name: 'point (x / y / detected?) of (pose/hand/face point)', use: 'Gets the position of a body, hand, or face point, or checks if it was detected.' },
      { name: 'remember face', use: 'Remembers the first detected face for later comparison.' },
      { name: 'clear remembered face', use: 'Forgets the remembered face.' },
      { name: 'show finger count', use: 'Shows the number of raised fingers on the preview screen.' },
      { name: 'play rock paper scissors', use: 'Reads your hand sign (rock/paper/scissors), lets the computer pick a move, and shows the result.' },
    ],
  },
  {
    id: 'sat',
    title: 'SAT (Satellite & Map)',
    color: '#2D9CDB',
    image: publicAsset('help/cat-sat.png'),
    imageAlt: 'SAT blocks',
    description: 'Work with live maps, 7-day weather, Air Quality (AQI), rain radar, wind vectors, storm satellite imagery, and distance tools.',
    blocks: [
      { name: 'set map center (lat, lon)', use: 'Moves the map center to the latitude and longitude you enter.' },
      { name: 'map zoom / layer', use: 'Sets zoom, opacity, and map style (street, satellite, topo, dark, none).' },
      { name: 'zoom map to India', use: 'Fits the map to show India, the Arabian Sea, and the Bay of Bengal.' },
      { name: 'marker (add / clear)', use: 'Adds a marker at the map center, or clears all markers.' },
      { name: 'picture on map (show/clear, opacity)', use: 'Shows the processed preview image on the map as an overlay, or clears it.' },
      { name: 'fetch 7-day weather & AQI at map centre', use: 'Fetches 168 hours of forecast data plus Air Quality (AQI, PM2.5) for the map center.' },
      { name: 'weather (value)', use: 'Reads hourly weather metrics (temp, wind, 700 hPa wind, UV, rain, pressure, AQI, PM2.5) from hour 0 to 167.' },
      { name: 'wind arrows (show / hide)', use: 'Displays 10m surface and 700 hPa steering wind direction arrows on the map.' },
      { name: 'forecast clouds (show / clear / animate)', use: 'Shows or animates forecast cloud cover on the map.' },
      { name: 'satellite clouds (show / clear / animate)', use: 'Shows real Himawari-9 infrared cloud & storm tops with interactive playback.' },
      { name: 'rain radar (show live / animate / clear)', use: 'Overlays live RainViewer precipitation radar and short-range nowcast frames.' },
      { name: 'cloud path (show / clear)', use: 'Shows where clouds are predicted to move next and displays a details card.' },
    ],
  },
  {
    id: 'spc',
    title: 'SPC (Space & Astronomy)',
    color: '#4F46E5',
    image: publicAsset('help/cat-sat.png'),
    imageAlt: 'SPC blocks',
    description: 'Explore NASA & ISRO space imagery, live asteroid/ISS/ISRO data, and analyze stars, craters, nebulae, and brightness.',
    blocks: [
      { name: 'load space image (source, query)', use: 'Loads real NASA APOD, ISRO mission (Chandrayaan / Aditya-L1 via Wikimedia Commons + NASA), Moon, Mars, Sun, Galaxy, Nebula, or ISS photos onto the stage.' },
      { name: 'load my space file (.fits / .png / .jpg)', use: 'Upload your own downloaded telescope .fits file or space image directly from your computer (works fully offline).' },
      { name: 'space image (title / date / source / description / width / height)', use: 'Reads details about the loaded NASA or ISRO space image.' },
      { name: 'find (stars / craters / bright spots)', use: 'Detects stars, lunar/Mars craters (with small/medium/large size breakdown), or bright deep-space regions using tile-based background subtraction.' },
      { name: 'find moving trails (asteroids / satellites)', use: 'Detects elongated bright streaks left by moving asteroids, meteors, or satellites.' },
      { name: 'compare space frames (save / align & diff / diff / blink / clear)', use: 'Auto-aligns two frames, blinks A ↔ B to spot moving objects, or highlights pixel differences.' },
      { name: 'measure star at (x, y, radius)', use: 'Aperture photometry: subtracts sky background and reports net flux, SNR, magnitude, and B-V temperature.' },
      { name: 'light curve (record / show / clear)', use: 'Tracks brightness across multiple frames to study exoplanet transits and variable stars.' },
      { name: 'line intensity slice (x1, y1 → x2, y2)', use: 'Plots brightness along any line across craters, comet tails, or planetary rings.' },
      { name: 'show brightness profile (center → edge)', use: 'Draws a mini radial brightness graph from the center of the space image outward.' },
      { name: 'show star temperature guide', use: 'Overlays an H-R spectral class guide card (O/B/A/F/G/K/M) with the image’s estimated temperature in Kelvin.' },
      { name: 'space view (stretch / nebula / solar / lunar / infrared / clear)', use: 'Applies simple astronomy enhancement modes to reveal faint stars, nebulae, solar flares, or craters.' },
      { name: 'stack images (add / average / median / clear)', use: 'Combines multiple faint frames to reduce noise and reveal faint galaxies or nebulae.' },
      { name: 'remove sky glow / light pollution', use: 'Subtracts uneven background glow so faint deep-sky details stand out.' },
      { name: 'scale (px = km) & measure', use: 'Draws a km scale bar and calculates real distance (such as crater diameter) between two points.' },
      { name: 'discovery pin (add / clear)', use: 'Places numbered notes on interesting objects and includes them in exported reports.' },
      { name: 'space (analysis value)', use: 'Reads counts, crater sizes, trails, SNR, photometry, B-V index, distance km, pins, stack count, and RGB %.' },
      { name: 'fetch space data (NASA asteroids / ISS / ISRO)', use: 'Downloads live near-Earth asteroid counts, ISS live position, or ISRO spacecraft records (with smart caching).' },
      { name: 'space data (value)', use: 'Reads numeric values from the fetched NASA, ISS, or ISRO space data.' },
      { name: 'export space report (PNG / CSV / JSON / Star catalog CSV)', use: 'Downloads a report card, CSV summary, JSON discovery log, or Astrometry star catalog CSV.' },
      { name: 'set NASA API key', use: 'Optional: use your own free NASA API key to avoid DEMO_KEY rate limits.' },
    ],
  },
  {
    id: 'classify',
    title: 'Classify',
    color: '#5CB1D6',
    image: publicAsset('help/cat-classify.png'),
    imageAlt: 'Classify blocks',
    description: 'Load a classifier model and recognize what is in the image.',
    blocks: [
      { name: 'load classifier', use: 'Loads a classification model (from the gallery or your own model).' },
      { name: 'classify image', use: 'Runs the loaded classifier on the current image/frame.' },
      { name: 'class (label / confidence / id)', use: 'Reads the classification result: label, confidence, or class id.' },
    ],
  },
  {
    id: 'object',
    title: 'Object',
    color: '#4B9CD3',
    image: publicAsset('help/cat-object.png'),
    imageAlt: 'Object blocks',
    description: 'Find objects using classic CV or a trained detector, and track regions you draw.',
    blocks: [
      { name: 'find regions (color / dark / bright)', use: 'Finds regions in the image by color/dark/bright areas (no training needed).' },
      { name: 'region (count / x / y / width / height / confidence)', use: 'Reads information about a found region.' },
      { name: 'track drawn regions', use: 'Tracks the regions you drew on the preview with the mouse.' },
      { name: 'drawn region (count / x / y / width / height / confidence)', use: 'Reads information about a drawn/tracked region.' },
      { name: 'Train YOLO (button)', use: 'Opens the YOLO trainer so you can train your own object detector.' },
      { name: 'object load', use: 'Loads an object detection model (COCO or a custom YOLO model).' },
      { name: 'detect objects', use: 'Runs object detection on the current image/frame.' },
      { name: 'classify detected', use: 'Runs the loaded classifier on every detected box (or a chosen label). The preview stays the same and each box label becomes e.g. "person: student 96%".' },
      { name: 'object (label / class / class confidence / confidence / x / y / width / height / count)', use: 'Reads detection results for a found object, including the classifier result when "classify detected" was used.' },
      { name: 'count [label] with class [name]', use: 'Counts how many detected boxes match a detector label and a classifier class (e.g. person + student). Use after detect + classify detected.' },
      { name: 'crop object', use: 'Crops the image to one detected object so you can inspect or process it further (replaces the preview). For many boxes, prefer "classify detected".' },
    ],
  },
];

const EXAMPLES = [
  {
    title: '1) Show a picture',
    steps: ['Drag Events → "when ▶ clicked" to the workspace.', 'Drag Media → "load image" and snap it under the start block.', 'Pick an image from the dropdown (or choose Browse…).', 'Click Run.'],
    tip: 'Tip: "load image" is the easiest first block to test your setup.',
  },
  {
    title: '2) Live camera with a filter',
    steps: ['Start with "when ▶ clicked".', 'Add "forever" from Control.', 'Inside forever, add Media → "video camera (live)".', 'Add Image Processing → "grayscale" or "edge detect".', 'Click Run, then Stop when you are done.'],
    tip: 'Tip: Use "forever" for live video so every frame gets processed.',
  },
  {
    title: '3) Detect a hand and count fingers',
    steps: ['Start with "when ▶ clicked" + "forever".', 'Add "video camera (live)".', 'Add Human → "analyze hand".', 'Add Human → "show finger count".', 'Run and hold your hand in front of the camera.'],
    tip: 'Tip: Good lighting helps hand and face detection work better.',
  },
  {
    title: '4) Alert when a person is detected',
    steps: ['Start with "when ▶ clicked" + "forever" + "video camera (live)".', 'Add Human → "analyze pose".', 'Add Control → "if / do / else".', 'Use a compare/condition to check "human # people > 0" (use Human → "human" value).', 'Inside "do", add Show → "play alert sound" and "show value".'],
    tip: 'Tip: Use "log value" to debug what your condition is reading.',
  },
  {
    title: '5) Green screen (chroma key)',
    steps: ['Load an image or camera frame.', 'Add Segmentation → "chroma key".', 'Set the color (R,G,B) close to your background and adjust tolerance.', 'Optionally add "blur" or "remove small regions" to clean the mask.'],
    tip: 'Tip: Small tolerance keeps details; larger tolerance removes more background.',
  },
  {
    title: '6) Find and label objects (no training)',
    steps: ['Load an image.', 'Add Object → "find regions" (choose color/dark/bright).', 'Keep boxes on to see each object, or use "drawn region" values with Show → "draw box".'],
    tip: 'Tip: The lesson at the end of this guide ("Draw Boxes on Objects Without Training") walks through both methods step by step.',
  },
  {
    title: '7) Multi-Model Pipeline (Detector + Classifier)',
    steps: [
      'Load an image or turn on the camera.',
      'Add Object → "object load" (choose COCO-SSD to find general objects like person, car, or apple).',
      'Add Object → "detect objects" (confidence 0.35, boxes on).',
      'Add Classify → "load classifier" (paste your Teachable Machine share link or packaged model.json).',
      'Add Object → "classify detected" (choose the label to classify, e.g. "person", "car", or "apple" — or "any").',
      'Click Run. Every detected box is cropped in memory, classified, and its label updates on the preview (e.g. "person: student 96%").',
      'Examples you can build with the same blocks:',
      '• School Gate: person (COCO-SSD) → Student (uniform) vs Public',
      '• Vehicle Inspection: car (COCO-SSD) → Sedan vs SUV',
      '• Fruit Quality: apple / banana (COCO-SSD) → Ripe vs Rotten',
    ],
    tip: 'Tip: The stage image is NOT replaced — all boxes stay visible. Use "object crop" only when you want to zoom into one object for extra image processing.',
  },
];

export function HelpDialog() {
  const showHelp = useLab((s) => s.showHelp);
  const setShowHelp = useLab((s) => s.setShowHelp);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showHelp) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowHelp(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showHelp, setShowHelp]);

  if (!showHelp) return null;

  return (
    <div className="help-overlay" role="dialog" aria-modal="true" aria-label="CV Lab Help Guide" onClick={(e) => { if (e.target === e.currentTarget) setShowHelp(false); }}>
      <div className="help-dialog">
        <div className="help-top">
          <div>
            <p className="help-eyebrow">TN SPARK · CV Lab</p>
            <h2 className="help-title">Help Guide — Using Blocks</h2>
            <p className="help-lead">
              Build vision pipelines by snapping blocks together. Pick a block from the left palette, drag it to the workspace, and connect it under <strong>when ▶ clicked</strong>.
            </p>
          </div>
          <button ref={closeRef} type="button" className="btn ghost help-close" onClick={() => setShowHelp(false)} aria-label="Close help">
            Close ✕
          </button>
        </div>

        <div className="help-body">
          <section className="help-section">
            <h3 className="help-h3">How to use CV Lab (Quick Start)</h3>
            <div className="help-quick">
              <div className="help-quick-card">
                <span className="help-step-num">1</span>
                <h4>Pick a category</h4>
                <p>Click a colored circle on the left toolbox (Events, Media, Image Processing, etc.).</p>
              </div>
              <div className="help-quick-card">
                <span className="help-step-num">2</span>
                <h4>Drag a block</h4>
                <p>Drag a block from the flyout into the workspace. Blocks snap together like puzzle pieces.</p>
              </div>
              <div className="help-quick-card">
                <span className="help-step-num">3</span>
                <h4>Set options</h4>
                <p>Change numbers, dropdowns, colors, or pick files inside the block fields.</p>
              </div>
              <div className="help-quick-card">
                <span className="help-step-num">4</span>
                <h4>Run &amp; observe</h4>
                <p>Press <strong>Run</strong> in the Preview panel. Watch the result on the stage and messages in the Run log.</p>
              </div>
            </div>
            <figure className="help-figure">
              <img src={publicAsset('help/app-overview.png')} alt="CV Lab workspace overview showing toolbox, blocks workspace, and preview" className="help-shot" loading="lazy" />
              <figcaption>CV Lab layout: block categories (left), workspace (center), preview &amp; run controls (right).</figcaption>
            </figure>
            <div className="help-note">
              <strong>Tip:</strong> Start with <em>Events → when ▶ clicked</em>, then add a <em>Media</em> block (like <em>load image</em> or <em>video camera</em>). Use <em>forever</em> when you want live camera/video processing.
            </div>
          </section>
          <section className="help-section">
            <h3 className="help-h3">Block Reference (All Categories)</h3>
            <p className="help-muted">Each category below shows its blocks with a picture, the block name, and what it does.</p>
            <div className="help-categories">
              {CATEGORIES.map((cat) => (
                <article key={cat.id} className="help-category" id={`help-cat-${cat.id}`}>
                  <div className="help-category-head">
                    <span className="help-cat-dot" style={{ background: cat.color }} />
                    <div>
                      <h4 className="help-cat-title">{cat.title}</h4>
                      <p className="help-cat-desc">{cat.description}</p>
                    </div>
                  </div>
                  <div className="help-category-body">
                    <figure className="help-figure help-figure-compact">
                      <img src={cat.image} alt={cat.imageAlt} className="help-shot help-shot-cat" loading="lazy" />
                      <figcaption>{cat.title} blocks</figcaption>
                    </figure>
                    <div className="help-block-list">
                      {cat.blocks.map((b) => (
                        <div key={b.name} className="help-block-row">
                          <div className="help-block-name">
                            <span className="help-block-pill" style={{ borderColor: cat.color, color: cat.color }}>{cat.title}</span>
                            <strong>{b.name}</strong>
                          </div>
                          <p className="help-block-use">{b.use}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="help-section">
            <h3 className="help-h3">Small Examples &amp; Tips</h3>
            <p className="help-muted">Try these mini-projects to learn the workflow step by step.</p>
            <div className="help-examples">
              {EXAMPLES.map((ex) => (
                <div key={ex.title} className="help-example-card">
                  <h4>{ex.title}</h4>
                  <ol>
                    {ex.steps.map((step, i) => <li key={i}>{step}</li>)}
                  </ol>
                  <p className="help-example-tip">{ex.tip}</p>
                </div>
              ))}
            </div>
          </section>


          <section className="help-section" id="help-lesson-classical">
            <h3 className="help-h3">Lesson: Draw Boxes on Objects Without Training (Classic CV)</h3>
            <p className="help-muted">
              You do <strong>not</strong> need a trained model to put boxes on objects. Classic CV looks at pixel colour and
              brightness, so it works instantly on any picture. There are two ways — pick whichever fits your image.
            </p>

            <div className="help-lesson-map">
              <figure className="help-figure help-figure-compact">
                <img
                  src={publicAsset('help/lesson-object-flyout.png')}
                  alt="Object category flyout showing the Classic section with find regions, region, track drawn regions and drawn region blocks"
                  className="help-shot help-shot-lesson-map"
                  loading="lazy"
                />
                <figcaption>Object category → Classic section.</figcaption>
              </figure>
              <div>
                <h4 className="help-lesson-subhead">The four blocks this lesson uses</h4>
                <ul className="help-tips-list">
                  <li><strong>find regions</strong> — looks for coloured spots, dark areas or bright areas and draws a box on each one.</li>
                  <li><strong>region</strong> — reads how many regions were found and how much area they cover.</li>
                  <li><strong>track drawn regions</strong> — follows the boxes you drew yourself (also works on video and camera).</li>
                  <li><strong>drawn region</strong> — reads the name, id, position, size, colour, match % or found? of a drawn box.</li>
                </ul>
              </div>
            </div>

            <div className="help-lesson-methods">
              <article className="help-lesson-card">
                <h4>Method 1 — Let CV Lab find the objects (find regions)</h4>
                <p className="help-lesson-tag">Best for: spots, stains, holes, cells, X-ray or scan defects.</p>
                <ol>
                  <li>Add <strong>Events → when ▶ clicked</strong>.</li>
                  <li>Snap <strong>Media → load image</strong> under it, then choose a picture from the dropdown (or <em>Browse…</em>).</li>
                  <li>Snap <strong>Object → find regions</strong> below that. Choose a mode:
                    <br /><em>coloured spots</em> (brown / yellow / dark patches), <em>dark areas</em> or <em>bright areas</em>.
                  </li>
                  <li>Set <strong>min size %</strong> — small values (0.1–0.3) find little marks, larger values (1–3) ignore tiny noise.</li>
                  <li>Keep <strong>boxes: on</strong> so every found region gets a rectangle and a label.</li>
                  <li>Press <strong>Run</strong>.</li>
                </ol>
                <p className="help-lesson-outcome">
                  You should see boxes like <em>spot 1</em>, <em>spot 2</em>… on the preview and a log line such as
                  “Found 4 regions · 3.6% of leaf”.
                </p>
                <figure className="help-figure">
                  <img
                    src={publicAsset('help/lesson-classical-boxes.jpg')}
                    alt="Leaf with four orange boxes drawn around the detected spots and a run log line reading Found 4 regions"
                    className="help-shot"
                    loading="lazy"
                  />
                  <figcaption>Method 1: <em>find regions → coloured spots</em> boxes each detected patch automatically.</figcaption>
                </figure>
              </article>

              <article className="help-lesson-card">
                <h4>Method 2 — Draw the box yourself (drawn regions)</h4>
                <p className="help-lesson-tag">Best for: one object you can see, and keeping it tracked in a video or camera.</p>
                <ol>
                  <li>Load a picture (or turn the camera on) and press <strong>Run</strong> once so the preview shows the image.</li>
                  <li>Under the preview, click <strong>Drawn object tracker → Draw on image</strong> so it reads <strong>ON</strong>.</li>
                  <li>Drag a rectangle around the object on the picture. A dashed box appears with a name (e.g. <em>Object 1 · #1</em>).</li>
                  <li>Rename it and pick its colour in the small row under the switch. Drag again to add more regions.</li>
                  <li>In the workspace add <strong>Object → track drawn regions</strong> (labels <em>on</em>).</li>
                  <li>Press <strong>Run</strong>. In live video or camera, add <strong>forever</strong> around the camera block so the region is followed every frame.</li>
                </ol>
                <p className="help-lesson-outcome">
                  The dashed box appears on the picture and the log says “Tracking 1 of 1 drawn region”. If nothing matches,
                  draw a tighter box around the object.
                </p>
                <figure className="help-figure">
                  <img
                    src={publicAsset('help/lesson-draw-toggle.png')}
                    alt="Drawn object tracker row with the draw-on toggle set to ON, a cyan colour swatch, an Object 1 name field and the #1 tag"
                    className="help-shot"
                    loading="lazy"
                  />
                  <figcaption>The switch and name row sit under the preview — no model needed.</figcaption>
                </figure>
                <figure className="help-figure">
                  <img
                    src={publicAsset('help/lesson-drawn-region.jpg')}
                    alt="Preview with a cyan dashed box labelled Object 1 around a leaf"
                    className="help-shot"
                    loading="lazy"
                  />
                  <figcaption>The box you dragged is labelled with its name and #id.</figcaption>
                </figure>
              </article>
            </div>

            <h4 className="help-lesson-subhead">Reading the results</h4>
            <div className="help-lesson-values">
              <div className="help-block-row">
                <div className="help-block-name"><strong>Object → region (count / area %)</strong></div>
                <p className="help-block-use">How many regions were found, and how much of the picture or leaf they cover.</p>
              </div>
              <div className="help-block-row">
                <div className="help-block-name"><strong>Object → drawn region (count / name / id / x / y / width / height / colour / match % / found?)</strong></div>
                <p className="help-block-use">Everything about a drawn box. Pick <em>any / first</em> or a named region on the right.</p>
              </div>
              <div className="help-block-row">
                <div className="help-block-name"><strong>Show → draw box (x, y, width, height, colour, thickness)</strong></div>
                <p className="help-block-use">Draws your own rectangle anywhere. Plug <em>drawn region</em> x / y / width / height into it to mark an object, or type numbers by hand.</p>
              </div>
              <div className="help-block-row">
                <div className="help-block-name"><strong>Object → my box (x1, y1, x2, y2, colour, thickness)</strong></div>
                <p className="help-block-use">Draw your own box from one corner to the other. Use it as the answer you compare the detected region with.</p>
              </div>
              <div className="help-block-row">
                <div className="help-block-name"><strong>Object → check overlap</strong></div>
                <p className="help-block-use">Compares your manual box with the best matching region: draws the detected box, your box and the shared area, then shows IoU % / intersection / union in the preview.</p>
              </div>
              <div className="help-block-row">
                <div className="help-block-name"><strong>Object → overlap (IoU % / intersection area / union area)</strong></div>
                <p className="help-block-use">The same numbers as a value — plug into <em>show value</em> or a comparison. IoU 100% means the two boxes match exactly.</p>
              </div>
              <div className="help-block-row">
                <div className="help-block-name"><strong>Show → show value / show text</strong></div>
                <p className="help-block-use">Print the count or area on the preview, e.g. “Spots found: 4”. Pick text size small / medium / large on the bottom row of the block.</p>
              </div>
            </div>

            <div className="help-note">
              <strong>Manual box + IoU:</strong> add <em>load image → find regions</em> first, then <em>my box</em> with the
              x1, y1, x2, y2 corners of the object, then <em>check overlap</em>. The preview shows the detected box (orange), your
              box (dashed) and the shared area (yellow) with IoU %, intersection and union in <em>px²</em>. Use
              <em> Object → overlap</em> with <em>show value</em> when you only want the number.
            </div>
            <div className="help-note">
              <strong>Choosing a mode:</strong> <em>coloured spots</em> compares colour, so use it for leaves, fruit, stains and
              traffic signs. <em>dark areas</em> and <em>bright areas</em> compare each pixel with its neighbours — ideal for
              X-ray, MRI, microscopy and document scans. If you get too many boxes, raise <em>min size %</em>; if boxes are
              missing, lower it.
            </div>
            <div className="help-note">
              <strong>When to train a model instead:</strong> classic CV follows colour and brightness rules. If your objects
              look different in every photo (many shapes, cluttered backgrounds), label a few pictures and use
              <em> Object → Train YOLO</em>. You can still start with this lesson to check that your camera and pictures work.
            </div>
          </section>

          <section className="help-section help-section-footer">
            <h3 className="help-h3">Quick Troubleshooting</h3>
            <ul className="help-tips-list">
              <li><strong>Nothing happens:</strong> Make sure your blocks are connected under <em>when ▶ clicked</em> and press <strong>Run</strong>.</li>
              <li><strong>No camera/video:</strong> Allow camera permission in the browser, or use <em>load image</em> to test with a picture.</li>
              <li><strong>Detection is not accurate:</strong> Improve lighting, keep the subject clear, and try adjusting threshold/size values.</li>
              <li><strong>Pipeline keeps running:</strong> Use <em>stop all</em> or press the <strong>Stop</strong> button.</li>
              <li><strong>Want to debug values:</strong> Use <em>log value</em> or <em>show value</em> to see what the blocks are producing.</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
