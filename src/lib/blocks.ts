import * as Blockly from 'blockly';
import { stage } from './stage';
import {
  POSE_LANDMARK_LABELS,
  POSE_LANDMARKS,
  HAND_FINGER_LABELS,
  HAND_FINGERS,
  FACE_POINTS,
} from './humanbody';

const FACE_POINT_LABELS: Record<string, string> = {
  face_center: 'Face Center',
  left_eye: 'Left Eye',
  right_eye: 'Right Eye',
  nose_tip: 'Nose Tip',
  mouth_left: 'Mouth Left',
  mouth_right: 'Mouth Right',
  left_ear: 'Left Ear',
  right_ear: 'Right Ear',
  chin: 'Chin',
  forehead: 'Forehead',
};
import {
  addImageUpload,
  addVideoUpload,
  getSamples,
  getVideos,
  loadImageElement,
} from './samples';
import { detectorState, COCO_LABELS } from './detector';
import { WEATHER_METRICS } from './weather';

export const CONDITIONS: [string, string][] = [
  ['image is loaded', 'image_loaded'],
  ['always', 'always'],
  ['never', 'never'],
  ['timer > 3 s', 'timer3'],
];

const DRAW_COLOURS: [string, string][] = [
  ['white', '#FFFFFF'],
  ['red', '#EF4444'],
  ['green', '#22C55E'],
  ['blue', '#3B82F6'],
  ['yellow', '#EAB308'],
  ['orange', '#F97316'],
  ['pink', '#EC4899'],
  ['cyan', '#06B6D4'],
];

function shadowNumber(block: Blockly.Block, input: string, value: number) {
  block.getInput(input)?.connection?.setShadowState({
    type: 'math_number',
    fields: { NUM: value },
  });
}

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

function objectLabelOptions(): [string, string][] {
  const labels = detectorState.getLabels();
  const options: [string, string][] = [['any', 'any']];
  // Before a model is loaded, offer the built-in COCO names so common labels
  // (traffic light, person, car…) can be picked straight away.
  for (const label of labels.length ? labels : COCO_LABELS) {
    if (label === 'any') continue;
    options.push([label, label]);
  }
  return options;
}

/** Dropdown that reads the labels of whichever object model is loaded. */
function objectLabelMenu(this: Blockly.FieldDropdown): [string, string][] {
  const options = objectLabelOptions();
  const current = this.getValue();
  if (current && !options.some(([, value]) => value === current)) {
    options.push([current, current]);
  }
  return options;
}

function attachFilePicker(field: Blockly.FieldDropdown, kind: 'image' | 'video') {  field.setValidator((newValue) => {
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

  hb_analyze_face: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('analyze face');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Detect faces and face points (eyes, nose, mouth) from the current image/camera frame.');
    },
  },
  hb_face_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('# faces');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Number of faces detected.');
    },
  },
  hb_face_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face x');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of the first detected face box.');
    },
  },
  hb_face_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face y');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of the first detected face box.');
    },
  },
  hb_face_w: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face width');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Width of the first detected face box.');
    },
  },
  hb_face_h: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face height');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Height of the first detected face box.');
    },
  },
  hb_face_point_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('face point x of')
        .appendField(new Blockly.FieldDropdown(FACE_POINTS.map((name) => [FACE_POINT_LABELS[name] || name, name])), 'POINT');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of a face point (eye, nose, mouth, etc.).');
    },
  },
  hb_face_point_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('face point y of')
        .appendField(new Blockly.FieldDropdown(FACE_POINTS.map((name) => [FACE_POINT_LABELS[name] || name, name])), 'POINT');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of a face point (eye, nose, mouth, etc.).');
    },
  },
  hb_face_remember: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('remember face');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Remember the first detected face for later comparison.');
    },
  },
  hb_face_clear_memory: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear remembered face');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Forget the remembered face.');
    },
  },
  hb_face_is_same: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('is same face?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip('True when the detected face matches the remembered face.');
    },
  },
  hb_face_match: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face match score');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('How similar the detected face is to the remembered face (0 to 1).');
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

  logic_and: {
    init(this: Blockly.Block) {
      this.appendValueInput('A').setCheck('Boolean');
      this.appendValueInput('B').setCheck('Boolean').appendField('and');
      this.setOutput(true, 'Boolean');
      this.setInputsInline(true);
      this.setStyle('control_style');
      this.setTooltip('True when both conditions are true. Nest to check 3 or more conditions.');
    },
  },
  logic_or: {
    init(this: Blockly.Block) {
      this.appendValueInput('A').setCheck('Boolean');
      this.appendValueInput('B').setCheck('Boolean').appendField('or');
      this.setOutput(true, 'Boolean');
      this.setInputsInline(true);
      this.setStyle('control_style');
      this.setTooltip('True when any one condition is true. Nest to check 3 or more conditions.');
    },
  },
  logic_not: {
    init(this: Blockly.Block) {
      this.appendValueInput('BOOL').setCheck('Boolean').appendField('not');
      this.setOutput(true, 'Boolean');
      this.setInputsInline(true);
      this.setStyle('control_style');
      this.setTooltip('True when the condition is false.');
    },
  },

  /* Display blocks - draw results onto the preview stage */
  display_text: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('"')
        .appendField(new Blockly.FieldTextInput(''), 'TEXT')
        .appendField('"');
      this.setOutput(true, 'String');
      this.setStyle('display_style');
      this.setTooltip('Type any text to show or join with values.');
    },
  },
  display_value: {
    init(this: any) {
      this.itemCount_ = 1;
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Show value(s) or text on the preview screen. Click + to add more.');
      this.updateShape_();
    },
    mutationToDom(this: any) {
      const container = Blockly.utils.xml.createElement('mutation');
      container.setAttribute('items', String(this.itemCount_ ?? 1));
      return container;
    },
    domToMutation(this: any, xml: Element) {
      this.itemCount_ = Math.max(1, parseInt(xml.getAttribute('items') || '1', 10) || 1);
      this.updateShape_();
    },
    saveExtraState(this: any) {
      return { itemCount: this.itemCount_ ?? 1 };
    },
    loadExtraState(this: any, state: any) {
      this.itemCount_ = Math.max(1, Number(state?.itemCount) || 1);
      this.updateShape_();
    },
    addItem_(this: any) {
      if ((this.itemCount_ ?? 1) >= 6) return;
      this.itemCount_ = (this.itemCount_ ?? 1) + 1;
      this.updateShape_();
    },
    removeItem_(this: any) {
      if ((this.itemCount_ ?? 1) <= 1) return;
      this.itemCount_ = (this.itemCount_ ?? 1) - 1;
      this.updateShape_();
    },
    updateShape_(this: any) {
      const count = Math.max(1, this.itemCount_ ?? 1);
      // Add missing inputs.
      for (let j = 0; j < count; j++) {
        const name = 'VALUE' + (j === 0 ? '' : j);
        if (!this.getInput(name)) {
          const input = this.appendValueInput(name);
          if (j === 0) input.appendField('show');
        }
      }
      // Remove extra inputs from the end.
      for (let j = count; ; j++) {
        const name = 'VALUE' + (j === 0 ? '' : j);
        if (!this.getInput(name)) break;
        this.removeInput(name);
      }

      if (this.getInput('ADD_ROW')) this.removeInput('ADD_ROW');
      const add = this.appendDummyInput('ADD_ROW');
      add.appendField(
        new Blockly.FieldImage(
          'data:image/svg+xml;utf8,' +
            encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#0f766e"/><path d="M8 4v8M4 8h8" stroke="white" stroke-width="1.8" stroke-linecap="round"/></svg>'),
          16,
          16,
          '+',
          () => this.addItem_(),
        ),
      );
      if (count > 1) {
        add.appendField(
          new Blockly.FieldImage(
            'data:image/svg+xml;utf8,' +
              encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#64748b"/><path d="M4 8h8" stroke="white" stroke-width="1.8" stroke-linecap="round"/></svg>'),
            16,
            16,
            '-',
            () => this.removeItem_(),
          ),
        );
      }

      // Keep ADD_ROW at the end.
      if (this.getInput('ADD_ROW')) this.moveInputBefore('ADD_ROW', null);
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
  hb_rock_paper_scissors: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('play rock paper scissors');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip(
        'Read the hand in front of the camera: fist = rock, two fingers = scissors, open palm = paper. The computer picks a move and the result appears on the preview.',
      );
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
      this.setTooltip('Browse for a picture on your computer.');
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
  sat_weather_fetch: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('fetch 3-day weather at map centre');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Download 72 hours of cloud cover, humidity, wind and rain from Open-Meteo for the current map centre.',
      );
    },
  },
  sat_weather_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('weather')
        .appendField(new Blockly.FieldDropdown(WEATHER_METRICS), 'METRIC')
        .appendField('at hour')
        .appendField(new Blockly.FieldNumber(0, 0, 71, 1), 'HOUR');
      this.setOutput(true, 'Number');
      this.setStyle('sat_style');
      this.setTooltip(
        'Read one hourly value from the fetched 3-day forecast (hour 0 = today 00:00).',
      );
    },
  },
  sat_cloud_cover_show: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOUR').setCheck('Number').appendField('show clouds at hour');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show the Open-Meteo cloud-cover value for one hour as a shaded patch at the map centre. This is a modelled value, not a satellite image.',
      );
      shadowNumber(this, 'HOUR', 0);
    },
  },
  sat_cloud_cover_clear: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear cloud cover');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Remove the cloud-cover patch. The stage cloud overlay (show clouds from stage) is not affected.',
      );
    },
  },
  sat_cloud_anim_start: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOUR').setCheck('Number').appendField('animate clouds from hour');
      this.appendValueInput('HOURS').setCheck('Number').appendField('for hours');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Play the 3-day forecast: clouds move downwind hour by hour, with shade and size from the hourly cloud cover.',
      );
      shadowNumber(this, 'HOUR', 0);
      shadowNumber(this, 'HOURS', 24);
    },
  },
  sat_cloud_anim_stop: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('stop cloud animation');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Stop the cloud animation and remove its trail.');
    },
  },
  sat_cloud_satellite_show: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show live satellite clouds');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Fetch the latest real Himawari-9 infrared image from NASA GIBS and show only the cloud area. Zoom 8–9 shows the whole cloud cluster.',
      );
    },
  },
  sat_cloud_satellite_animate: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOURS')
        .setCheck('Number')
        .appendField('animate satellite clouds for last hours');
      this.appendValueInput('STEP')
        .setCheck('Number')
        .appendField('every minutes');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Play real Himawari-9 satellite frames from the last hours. Long windows are sampled to at most 12 frames. Clouds move exactly where the satellite observed them, not by a forecast model.',
      );
      shadowNumber(this, 'HOURS', 6);
      shadowNumber(this, 'STEP', 30);
    },
  },
  sat_cloud_satellite_clear: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear satellite clouds');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove the real satellite cloud overlay from the SAT map.');
    },
  },
  sat_cloud_path_show: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOUR').setCheck('Number').appendField('show where clouds go next from hour');
      this.appendValueInput('HOURS')
        .setCheck('Number')
        .appendField('for hours');
      this.appendValueInput('STEP')
        .setCheck('Number')
        .appendField('every minutes');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Predict where the cloud cluster will move next. Uses real satellite frame motion when available; falls back to 700 hPa forecast wind. Shows path, time chips, and a details card.',
      );
      shadowNumber(this, 'HOUR', 0);
      shadowNumber(this, 'HOURS', 3);
      shadowNumber(this, 'STEP', 30);
    },
  },
  sat_cloud_path_clear: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear cloud path');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove the predicted cloud path and details card from the SAT map.');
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
  model_label_is: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model label is')
        .appendField(new Blockly.FieldTextInput('Class 1'), 'LABEL');
      this.setOutput(true, 'Boolean');
      this.setStyle('model_style');
      this.setTooltip('True when the last predicted label matches this name (any model/class).');
    },
  },
  model_confidence_above: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model confidence >')
        .appendField(new Blockly.FieldNumber(0.7, 0, 1, 0.01), 'VALUE');
      this.setOutput(true, 'Boolean');
      this.setStyle('model_style');
      this.setTooltip('True when the last prediction confidence is above this value.');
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

/* ------------------------------------------------------------------ */
/* Object detection blocks                                             */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  object_load: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object load')
        .appendField(
          new Blockly.FieldDropdown([
            ['COCO-SSD', 'coco'],
            ['Custom TFJS', 'tfjs'],
          ]),
          'KIND',
        )
        .appendField(new Blockly.FieldTextInput(''), 'URL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Load the built-in COCO-SSD model, or a custom TFJS detector from a model.json / folder URL.',
      );
    },
  },
  object_detect: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('detect objects');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Find every object in the current preview frame and cache the boxes.');
    },
  },
  object_draw: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('draw boxes')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Show or hide the detection rectangles on the preview.');
    },
  },
  object_threshold: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object confidence above')
        .appendField(new Blockly.FieldNumber(0.35, 0.05, 0.95, 0.05), 'VALUE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Only keep object detections at or above this confidence (0–1). Lower it if a real model shows no boxes.',
      );
    },
  },
  object_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object count')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('How many objects of this label were detected (any = all objects).');
    },
  },
  object_summary: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('counts of each object');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip(
        'A text list of how many boxes were found for each label, e.g. "Leaf Blast x2, Tungro x1".',
      );
    },
  },
  object_types: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('number of object types');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('How many different labels were detected (e.g. 2 diseases).');
    },
  },
  object_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object x')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Left edge of the best matching box, in preview pixels.');
    },
  },
  object_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object y')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Top edge of the best matching box, in preview pixels.');
    },
  },
  object_w: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object width')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Width of the best matching box, in preview pixels.');
    },
  },
  object_h: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object height')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Height of the best matching box, in preview pixels.');
    },
  },
  object_confidence: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object confidence')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Confidence of the best matching box, from 0 to 1.');
    },
  },
  object_label: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object label')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip('Name of the best matching detection (e.g. the disease name).');
    },
  },
  object_colour: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('colour of object')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip(
        'Reads the brightest coloured pixels inside the best matching box: red, orange, yellow, green, cyan, blue, purple, pink, white, grey, dark or unknown.',
      );
    },
  },
  object_signal: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('traffic signal of object')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip(
        'Turns the colour inside the best matching box into RED, YELLOW, GREEN or UNKNOWN.',
      );
    },
  },
  object_found: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object found')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL')
        .appendField('?');
      this.setOutput(true, 'Boolean');
      this.setStyle('object_style');
      this.setTooltip('True when at least one object with this label was detected.');
    },
  },
  object_crop: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('crop object')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Cut out the best matching detection so later model / image blocks work on just that object.',
      );
    },
  },
});

/* ------------------------------------------------------------------ */
/* Leaf disease spot blocks                                            */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  spots_find: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('find disease spots')
        .appendField('min size %')
        .appendField(new Blockly.FieldNumber(0.3, 0.05, 5, 0.05), 'MIN');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Finds brown / yellow / dark diseased patches on the leaf and boxes each one. Colour-based: keep the leaf on a plain background and fill most of the picture.',
      );
    },
  },
  spots_draw: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('draw spot boxes')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Show or hide the disease-spot rectangles on the preview.');
    },
  },
  spots_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('number of disease spots');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('How many diseased patches were found by the last "find disease spots" block.');
    },
  },
  spots_area: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('diseased area %');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Percentage of the leaf covered by the detected diseased patches.');
    },
  },
});

/* ------------------------------------------------------------------ */
/* Drawing blocks (Display)                                            */
/* ------------------------------------------------------------------ */

function addColourAndThickness(block: Blockly.Block) {
  block
    .appendDummyInput()
    .appendField('colour')
    .appendField(new Blockly.FieldDropdown(DRAW_COLOURS), 'COLOUR')
    .appendField('thickness')
    .appendField(new Blockly.FieldNumber(2, 1, 20, 1), 'THICKNESS');
}

Blockly.common.defineBlocks({
  display_draw_box: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('draw box');
      this.appendValueInput('X').setCheck('Number').appendField('x');
      this.appendValueInput('Y').setCheck('Number').appendField('y');
      this.appendValueInput('W').setCheck('Number').appendField('width');
      this.appendValueInput('H').setCheck('Number').appendField('height');
      addColourAndThickness(this);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Draw a rectangle on the preview. Plug object x / y / width / height into it.');
      shadowNumber(this, 'X', 10);
      shadowNumber(this, 'Y', 10);
      shadowNumber(this, 'W', 100);
      shadowNumber(this, 'H', 100);
    },
  },
  display_draw_line: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('draw line');
      this.appendValueInput('X1').setCheck('Number').appendField('x1');
      this.appendValueInput('Y1').setCheck('Number').appendField('y1');
      this.appendValueInput('X2').setCheck('Number').appendField('x2');
      this.appendValueInput('Y2').setCheck('Number').appendField('y2');
      addColourAndThickness(this);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Draw a straight line between two points on the preview.');
      shadowNumber(this, 'X1', 10);
      shadowNumber(this, 'Y1', 10);
      shadowNumber(this, 'X2', 200);
      shadowNumber(this, 'Y2', 200);
    },
  },
  display_draw_circle: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('draw circle');
      this.appendValueInput('X').setCheck('Number').appendField('x');
      this.appendValueInput('Y').setCheck('Number').appendField('y');
      this.appendValueInput('R').setCheck('Number').appendField('radius');
      addColourAndThickness(this);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Draw a circle on the preview. Plug object x / y into it.');
      shadowNumber(this, 'X', 100);
      shadowNumber(this, 'Y', 100);
      shadowNumber(this, 'R', 40);
    },
  },
  display_clear_drawings: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear drawings');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Remove boxes, lines and circles drawn on the preview.');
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
