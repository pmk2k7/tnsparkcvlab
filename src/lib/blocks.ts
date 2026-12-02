import * as Blockly from 'blockly';
import { stage } from './stage';
import {
  POSE_LANDMARK_LABELS,
  POSE_LANDMARKS,
  HAND_FINGER_LABELS,
  HAND_FINGERS,
} from './humanbody';
import {
  addImageUpload,
  addVideoUpload,
  getSamples,
  getVideos,
  loadImageElement,
} from './samples';

export const CONDITIONS: [string, string][] = [
  ['image is loaded', 'image_loaded'],
  ['always', 'always'],
  ['never', 'never'],
  ['timer > 3 s', 'timer3'],
];

function imageOptions(): [string, string][] {
  const opts: [string, string][] = getSamples()
    .filter((s) => !s.builtin)
    .map((s) => [s.name, s.id]);
  opts.push(['Browse…', '__browse__']);
  return opts;
}

function videoOptions(): [string, string][] {
  const opts: [string, string][] = getVideos().map((v) => [v.name, v.id]);
  opts.push(['Browse…', '__browse__']);
  return opts;
}

function attachFilePicker(field: Blockly.FieldDropdown, kind: 'image' | 'video') {
  field.setValidator((newValue) => {
    if (newValue !== '__browse__') return newValue;

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = kind === 'image' ? 'image/*' : 'video/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (kind === 'image') {
        const sample = await addImageUpload(file);
        field.setOptions(imageOptions());
        field.setValue(sample.id);
        // Immediately show the browsed image in the preview
        try {
          const image = await loadImageElement(sample.url);
          stage.setImage(image, sample.name);
        } catch {
          /* ignore */
        }
      } else {
        const clip = addVideoUpload(file);
        field.setOptions(videoOptions());
        field.setValue(clip.id);
      }
    };
    input.click();
    return null;
  });
}

/* ------------------------------------------------------------------ */
/* Static blocks                                                       */
/* ------------------------------------------------------------------ */

const staticBlocks: object[] = [
  {
    type: 'event_when_start',
    message0: 'when ▶ clicked',
    nextStatement: null,
    hat: 'cap',
    style: 'events_style',
    tooltip: 'Runs the blocks underneath when you press Run.',
  },
  {
    type: 'control_wait',
    message0: 'wait %1 seconds',
    args0: [
      { type: 'field_number', name: 'SECONDS', value: 1, min: 0.1, max: 60, precision: 0.1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Pause the pipeline for a moment.',
  },
  {
    type: 'control_repeat',
    message0: 'repeat %1',
    args0: [{ type: 'field_number', name: 'TIMES', value: 10, min: 1, max: 1000, precision: 1 }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Run the blocks inside this loop a fixed number of times.',
  },
  {
    type: 'control_forever',
    message0: 'forever',
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Keep running the blocks inside until you press Stop.',
  },
  {
    type: 'control_if',
    message0: 'if %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Run the blocks inside only when the test is true.',
  },
  {
    type: 'control_if_else',
    message0: 'if %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    message2: 'else',
    message3: '%1',
    args3: [{ type: 'input_statement', name: 'ELSE' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Choose between two sets of blocks.',
  },
  {
    type: 'control_wait_until',
    message0: 'wait until %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Hold the pipeline until the test becomes true.',
  },
  {
    type: 'control_repeat_until',
    message0: 'repeat until %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Keep looping until the test becomes true.',
  },
  {
    type: 'control_stop_all',
    message0: 'stop all',
    previousStatement: null,
    style: 'control_style',
    tooltip: 'Stop the whole pipeline right here.',
  },
  {
    type: 'image_rgb',
    message0: 'set RGB  R %1  G %2  B %3',
    args0: [
      { type: 'field_number', name: 'R', value: 100, min: 0, max: 200, precision: 1 },
      { type: 'field_number', name: 'G', value: 100, min: 0, max: 200, precision: 1 },
      { type: 'field_number', name: 'B', value: 100, min: 0, max: 200, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Scale the red, green and blue channels. 100% leaves the colour unchanged.',
  },
  {
    type: 'image_grayscale',
    message0: 'grayscale %1',
    args0: [
      {
        type: 'field_dropdown',
        name: 'METHOD',
        options: [
          ['luminosity', 'luminosity'],
          ['average', 'average'],
          ['lightness', 'lightness'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Convert the picture to shades of grey.',
  },
  {
    type: 'image_threshold',
    message0: 'threshold at %1 %2',
    args0: [
      { type: 'field_number', name: 'LEVEL', value: 128, min: 0, max: 255, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'METHOD',
        options: [
          ['binary', 'binary'],
          ['otsu', 'otsu'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Turn the picture black and white at a brightness level.',
  },
  {
    type: 'image_edge',
    message0: 'edge detect %1',
    args0: [
      {
        type: 'field_dropdown',
        name: 'KERNEL',
        options: [
          ['sobel', 'sobel'],
          ['prewitt', 'prewitt'],
          ['laplacian', 'laplacian'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Highlight the outlines in the picture.',
  },
  {
    type: 'image_invert',
    message0: 'Invert',
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Flip every colour to its opposite (negative).',
  },
  {
    type: 'image_transparent',
    message0: 'make transparent %1 %2',
    args0: [
      { type: 'field_number', name: 'LEVEL', value: 60, min: 0, max: 255, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'MODE',
        options: [
          ['below', 'below'],
          ['above', 'above'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Make pixels below (or above) a brightness level transparent.',
  },
  {
    type: 'seg_chroma_key',
    message0: 'chroma key  R %1  G %2  B %3  tol %4',
    args0: [
      { type: 'field_number', name: 'R', value: 0, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'G', value: 255, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'B', value: 0, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'TOL', value: 30, min: 0, max: 100, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Remove pixels matching a colour within tolerance (green screen).',
  },
  {
    type: 'seg_blur',
    message0: 'blur %1 size %2',
    args0: [
      { type: 'field_dropdown', name: 'TYPE', options: [['gaussian', 'gaussian'], ['box', 'box']] },
      { type: 'field_dropdown', name: 'SIZE', options: [['3', '3'], ['5', '5'], ['7', '7']] },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Soften the image with a blur kernel.',
  },
  {
    type: 'seg_erode',
    message0: 'erode  iters %1  size %2',
    args0: [
      { type: 'field_number', name: 'ITERS', value: 1, min: 1, max: 5, precision: 1 },
      { type: 'field_dropdown', name: 'SIZE', options: [['3', '3'], ['5', '5']] },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Shrink foreground regions — remove small background noise.',
  },
  {
    type: 'seg_dilate',
    message0: 'dilate  iters %1  size %2',
    args0: [
      { type: 'field_number', name: 'ITERS', value: 1, min: 1, max: 5, precision: 1 },
      { type: 'field_dropdown', name: 'SIZE', options: [['3', '3'], ['5', '5']] },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Expand foreground regions — fill gaps in the mask.',
  },
  {
    type: 'seg_contour',
    message0: 'contour detect  min area %1',
    args0: [
      { type: 'field_number', name: 'MINAREA', value: 100, min: 0, max: 10000, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Highlight the outlines of foreground objects.',
  },
  {
    type: 'seg_alpha',
    message0: 'alpha %1  value %2',
    args0: [
      { type: 'field_dropdown', name: 'MODE', options: [['set', 'set'], ['clear', 'clear']] },
      { type: 'field_number', name: 'VAL', value: 128, min: 0, max: 255, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Set or clear the alpha (transparency) channel.',
  },
];

Blockly.common.defineBlocksWithJsonArray(staticBlocks);

/* ------------------------------------------------------------------ */
/* Human Body blocks                                                   */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  hb_analyze_pose: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('analyze pose');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Analyze the current image for human pose detection.');
    },
  },
  hb_pose_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('# people');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Number of people detected in the image.');
    },
  },
  hb_pose_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('pose x of')
        .appendField(
          new Blockly.FieldDropdown(
            POSE_LANDMARKS.map((name) => [POSE_LANDMARK_LABELS[name], name]),
          ),
          'LANDMARK',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of a body landmark.');
    },
  },
  hb_pose_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('pose y of')
        .appendField(
          new Blockly.FieldDropdown(
            POSE_LANDMARKS.map((name) => [POSE_LANDMARK_LABELS[name], name]),
          ),
          'LANDMARK',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of a body landmark.');
    },
  },
  hb_pose_detected: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('is')
        .appendField(
          new Blockly.FieldDropdown(
            POSE_LANDMARKS.map((name) => [POSE_LANDMARK_LABELS[name], name]),
          ),
          'LANDMARK',
        )
        .appendField('detected?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip('Whether a body landmark is detected.');
    },
  },
  hb_analyze_hand: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('analyze hand');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Analyze the current image for hand detection.');
    },
  },
  hb_hand_detected: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('is hand detected?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip('Whether a hand is detected in the image.');
    },
  },
  hb_hand_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('hand x of')
        .appendField(
          new Blockly.FieldDropdown(
            HAND_FINGERS.map((name) => [HAND_FINGER_LABELS[name], name]),
          ),
          'FINGER',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of a hand landmark.');
    },
  },
  hb_hand_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('hand y of')
        .appendField(
          new Blockly.FieldDropdown(
            HAND_FINGERS.map((name) => [HAND_FINGER_LABELS[name], name]),
          ),
          'FINGER',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of a hand landmark.');
    },
  },
  hb_finger_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('finger count');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Number of fingers held up.');
    },
  },
  hb_hand_sign: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('hand sign');
      this.setOutput(true, 'String');
      this.setStyle('humanbody_style');
      this.setTooltip('Detected hand gesture (fist, peace, open, etc.).');
    },
  },

  /* Value-input control blocks — let reporter / boolean blocks plug in */
  control_if_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('COND').setCheck('Boolean').appendField('if');
      this.appendStatementInput('DO').appendField('do');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Run the blocks inside only when the connected value is true.');
    },
  },
  control_if_else_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('COND').setCheck('Boolean').appendField('if');
      this.appendStatementInput('DO').appendField('do');
      this.appendStatementInput('ELSE').appendField('else');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Choose between two sets of blocks using a connected value.');
    },
  },
  log_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('VALUE').appendField('log value');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Write the connected value to the Run log.');
    },
  },

  /* Display blocks — draw results onto the preview stage */
  display_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('VALUE').appendField('show');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Show the connected value on the preview screen.');
    },
  },
  hb_show_fingers: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show finger count');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Show the number of raised fingers on the preview screen.');
    },
  },
});

/* ------------------------------------------------------------------ */
/* Media blocks with live file lists                                   */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  media_camera_toggle: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('camera')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Turn the camera on (take a photo) or off (clear the preview).');
    },
  },
  media_load_image: {
    init(this: Blockly.Block) {
      const field = new Blockly.FieldDropdown(imageOptions);
      attachFilePicker(field, 'image');
      this.appendDummyInput()
        .appendField('load image')
        .appendField(field, 'SRC');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Load a sample picture, or browse for one on your computer.');
    },
  },
  media_camera: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('camera')
        .appendField(
          new Blockly.FieldDropdown([
            ['snapshot', 'snapshot'],
            ['auto', 'auto'],
          ]),
          'MODE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip(
        'Take one photo from the webcam. Without a webcam a simulated capture is used.',
      );
    },
  },
  media_video: {
    init(this: Blockly.Block) {
      const field = new Blockly.FieldDropdown(videoOptions);
      attachFilePicker(field, 'video');
      this.appendDummyInput()
        .appendField('video')
        .appendField(field, 'SRC')
        .appendField('at')
        .appendField(new Blockly.FieldNumber(24, 1, 60, 1), 'FPS')
        .appendField('fps');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Play a video file and send each frame to the preview.');
    },
  },
  media_video_camera: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('video camera')
        .appendField(
          new Blockly.FieldDropdown([
            ['live', 'live'],
            ['simulate', 'simulate'],
          ]),
          'MODE',
        )
        .appendField('at')
        .appendField(new Blockly.FieldNumber(15, 1, 60, 1), 'FPS')
        .appendField('fps');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Stream live frames from the webcam. Falls back to a simulation.');
    },
  },
});

Blockly.common.defineBlocks({
  sat_map_set_center: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('set map center lat')
        .appendField(new Blockly.FieldNumber(11.0168, -90, 90, 0.0001), 'LAT')
        .appendField('lon')
        .appendField(new Blockly.FieldNumber(76.9558, -180, 180, 0.0001), 'LON');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Move the SAT map centre to the given latitude and longitude.');
    },
  },
  sat_map_zoom: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map zoom')
        .appendField(new Blockly.FieldNumber(12, 1, 19, 1), 'ZOOM');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Set the SAT map zoom level (1 = world, 19 = street).');
    },
  },
  sat_map_add_marker: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('add marker')
        .appendField(new Blockly.FieldTextInput('Home'), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Add a marker at the current SAT map centre.');
    },
  },
  sat_map_clear_markers: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear markers');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove all markers from the SAT map.');
    },
  },
  sat_map_set_layer: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map layer')
        .appendField(
          new Blockly.FieldDropdown([
            ['street', 'street'],
            ['satellite', 'satellite'],
            ['none', 'none'],
          ]),
          'LAYER',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Choose the SAT map tile layer.');
    },
  },
  sat_map_opacity: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map opacity')
        .appendField(new Blockly.FieldNumber(65, 0, 100, 1), 'OPACITY');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Set the cloud overlay opacity on the SAT map, in percent.');
    },
  },
  sat_map_cloud_from_stage: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show clouds from stage');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Place the processed preview image as a cloud layer on the SAT map.');
    },
  },
  sat_map_clear_clouds: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear clouds');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove the cloud overlay from the SAT map.');
    },
  },
});

/* ------------------------------------------------------------------ */
/* Model blocks                                                         */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  model_load: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model load')
        .appendField(new Blockly.FieldTextInput(''), 'URL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip('Load a Teachable Machine model from its share link.');
    },
  },
  model_predict: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('predict from stage');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip('Classify the current preview frame and cache the result.');
    },
  },
  model_label: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('model label');
      this.setOutput(true, 'String');
      this.setStyle('model_style');
      this.setTooltip('The predicted class name from the last prediction.');
    },
  },
  model_confidence: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('model confidence');
      this.setOutput(true, 'Number');
      this.setStyle('model_style');
      this.setTooltip('Confidence of the last prediction, from 0 to 1.');
    },
  },
  model_threshold: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model threshold')
        .appendField(new Blockly.FieldNumber(0.7, 0, 1, 0.01), 'VALUE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip('Ignore predictions below this confidence and show Unknown.');
    },
  },
  model_smooth: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model smooth')
        .appendField(new Blockly.FieldNumber(5, 1, 20, 1), 'FRAMES');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip('Vote across the last N frames so the label stays steady.');
    },
  },
});

/** Re-read uploaded images / videos into every open media block. */
export function refreshMediaFields(workspace: Blockly.Workspace) {
  for (const block of workspace.getAllBlocks(false)) {
    const src = block.getField('SRC');
    if (src instanceof Blockly.FieldDropdown) {
      const isVideo = block.type === 'media_video';
      const current = src.getValue();
      src.setOptions(isVideo ? videoOptions() : imageOptions());
      const stillValid = (isVideo ? videoOptions() : imageOptions()).some(
        ([, value]) => value === current,
      );
      if (stillValid) src.setValue(current);
    }
  }
}
