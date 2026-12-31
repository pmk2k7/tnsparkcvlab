import * as Blockly from 'blockly';

export const BLOCK_COLORS = {
  events: '#FFBF00',
  control: '#FFAB19',
  display: '#DB2777',
  media: '#4C97FF',
  image: '#0FBD8C',
  segmentation: '#E4572E',
  humanbody: '#7B2CBF',
  sat: '#2563EB',
  spc: '#4F46E5',
  model: '#14B8A6',
  object: '#65A30D',
};

/**
 * Toolbox dot colour for each category, keyed by the category label so the
 * dots always match the blocks inside them, whatever order the toolbox uses.
 */
export const CATEGORY_COLOURS: Record<string, string> = {
  Events: BLOCK_COLORS.events,
  Control: BLOCK_COLORS.control,
  Show: BLOCK_COLORS.display,
  Media: BLOCK_COLORS.media,
  'Image Processing': BLOCK_COLORS.image,
  Segmentation: BLOCK_COLORS.segmentation,
  Classify: BLOCK_COLORS.model,
  Object: BLOCK_COLORS.object,
  Human: BLOCK_COLORS.humanbody,
  SAT: BLOCK_COLORS.sat,
  SPC: BLOCK_COLORS.spc,
};

export function categoryColour(name: string): string {
  return CATEGORY_COLOURS[name.trim()] ?? '#9AA3AE';
}

export const milkTheme = Blockly.Theme.defineTheme('milklab', {
  name: 'milklab',
  base: Blockly.Themes.Zelos,
  blockStyles: {
    events_style: {
      colourPrimary: '#FFBF00',
      colourSecondary: '#E5AC00',
      colourTertiary: '#C79300',
    },
    control_style: {
      colourPrimary: '#FFAB19',
      colourSecondary: '#E09414',
      colourTertiary: '#BE7E10',
    },
    display_style: {
      colourPrimary: '#DB2777',
      colourSecondary: '#BE185D',
      colourTertiary: '#9D174D',
    },
    media_style: {
      colourPrimary: '#4C97FF',
      colourSecondary: '#3D7EDB',
      colourTertiary: '#2E63B0',
    },
    image_style: {
      colourPrimary: '#0FBD8C',
      colourSecondary: '#0CA277',
      colourTertiary: '#08805D',
    },
    segmentation_style: {
      colourPrimary: '#E4572E',
      colourSecondary: '#C94A26',
      colourTertiary: '#A83D1F',
    },
    humanbody_style: {
      colourPrimary: '#7B2CBF',
      colourSecondary: '#6A24A3',
      colourTertiary: '#5A1F8A',
    },
    sat_style: {
      colourPrimary: '#2563EB',
      colourSecondary: '#1D4ED8',
      colourTertiary: '#1E40AF',
    },
    spc_style: {
      colourPrimary: '#4F46E5',
      colourSecondary: '#4338CA',
      colourTertiary: '#3730A3',
    },
    model_style: {
      colourPrimary: '#14B8A6',
      colourSecondary: '#0D9488',
      colourTertiary: '#0F766E',
    },
    object_style: {
      colourPrimary: '#65A30D',
      colourSecondary: '#4D7C0F',
      colourTertiary: '#3F6212',
    },
    variable_blocks: {
      colourPrimary: '#8B5CF6',
      colourSecondary: '#7C3AED',
      colourTertiary: '#6D28D9',
    },
  },
  categoryStyles: {
    events_category: { colour: '#FFBF00' },
    control_category: { colour: '#FFAB19' },
    display_category: { colour: '#DB2777' },
    media_category: { colour: '#4C97FF' },
    image_category: { colour: '#0FBD8C' },
    segmentation_category: { colour: '#E4572E' },
    humanbody_category: { colour: '#7B2CBF' },
    sat_category: { colour: '#2563EB' },
    spc_category: { colour: '#4F46E5' },
    model_category: { colour: '#14B8A6' },
    object_category: { colour: '#65A30D' },
  },
  componentStyles: {
    workspaceBackgroundColour: '#FAF8F3',
    toolboxBackgroundColour: '#FFFDF9',
    toolboxForegroundColour: '#1E293B',
    flyoutBackgroundColour: '#FFFDF9',
    flyoutForegroundColour: '#1E293B',
    flyoutOpacity: 1,
    scrollbarColour: '#D8CEBB',
    scrollbarOpacity: 0.75,
    insertionMarkerColour: '#1E293B',
    insertionMarkerOpacity: 0.3,
    cursorColour: '#1E293B',
  },
  fontStyle: {
    family: '"Segoe UI", Inter, system-ui, -apple-system, sans-serif',
    weight: '600',
    size: 11,
  },
});
