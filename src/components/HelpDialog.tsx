import { useEffect, useRef } from 'react';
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
    image: '/help/cat-events.png',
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
    image: '/help/cat-control.png',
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
    image: '/help/cat-show.png',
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
    image: '/help/cat-media.png',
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
    image: '/help/cat-image.png',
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
    image: '/help/cat-segmentation.png',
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
    image: '/help/cat-human.png',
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
    image: '/help/cat-sat.png',
    imageAlt: 'SAT blocks',
    description: 'Work with maps, weather, clouds, and satellite views.',
    blocks: [
      { name: 'set map center (lat, lon)', use: 'Moves the map center to the latitude and longitude you enter.' },
      { name: 'map zoom / layer', use: 'Sets the map zoom level or switches the map layer (street/satellite/none).' },
      { name: 'marker (add / clear)', use: 'Adds a marker at the map center, or clears all markers.' },
      { name: 'picture on map (show/clear, opacity)', use: 'Shows the processed preview image on the map as an overlay, or clears it.' },
      { name: 'fetch 3-day weather at map centre', use: 'Fetches weather forecast data for the current map center.' },
      { name: 'weather (value)', use: 'Reads a weather value (like temperature, wind, or rain) from the fetched forecast.' },
      { name: 'forecast clouds (show / clear / animate)', use: 'Shows or animates forecast cloud cover on the map.' },
      { name: 'satellite clouds (show / clear / refresh)', use: 'Shows real satellite cloud imagery on the map and can refresh it.' },
      { name: 'cloud path (show / clear)', use: 'Shows where clouds are predicted to move next and displays a details card.' },
    ],
  },
  {
    id: 'classify',
    title: 'Classify',
    color: '#5CB1D6',
    image: '/help/cat-classify.png',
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
    image: '/help/cat-object.png',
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
      { name: 'object (label / confidence / x / y / width / height / count)', use: 'Reads detection results for a found object.' },
      { name: 'crop object', use: 'Crops the image to a detected object so you can inspect or process it further.' },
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
    steps: ['Load an image.', 'Add Object → "find regions" (choose color/dark/bright).', 'Add Show → "draw box" or "show value" with Object → "region" values (x, y, width, height).'],
    tip: 'Tip: "Find regions" is the quick classic method when you do not have a trained model.',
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
              <img src="/help/app-overview.png" alt="CV Lab workspace overview showing toolbox, blocks workspace, and preview" className="help-shot" loading="lazy" />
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
