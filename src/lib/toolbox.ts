import * as Blockly from 'blockly';

export const DISPLAY_CATEGORY_CALLBACK = 'CVLAB_DISPLAY';

/**
 * Display category flyout. Besides the drawing / text blocks it also holds the
 * standard Blockly variable tools, so a teacher can create a variable without
 * leaving the category they are already using.
 */
function withNumberShadow(
  items: Blockly.utils.toolbox.FlyoutItemInfoArray,
): Blockly.utils.toolbox.FlyoutItemInfoArray {
  return items.map((item) => {
    const block = item as Blockly.utils.toolbox.BlockInfo;
    if (item.kind === 'block' && block.type === 'variables_set') {
      return {
        ...block,
        inputs: {
          ...(block.inputs ?? {}),
          VALUE: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
        },
      };
    }
    return item;
  });
}

export function displayFlyoutItems(
  workspace: Blockly.WorkspaceSvg,
): Blockly.utils.toolbox.FlyoutItemInfoArray {
  return [
    { kind: 'label', text: 'Variables' },
    // Button + set / change / get blocks for the variables that already exist.
    ...withNumberShadow(Blockly.Variables.flyoutCategory(workspace)),
    { kind: 'sep' },
    { kind: 'block', type: 'display_value' },
    { kind: 'block', type: 'display_text' },
    { kind: 'block', type: 'display_alert_sound' },
    { kind: 'block', type: 'display_draw_box' },
    { kind: 'block', type: 'display_draw_line' },
    { kind: 'block', type: 'display_draw_circle' },
    { kind: 'block', type: 'display_clear_drawings' },
  ];
}

export const toolbox: Blockly.utils.toolbox.ToolboxDefinition = {
  kind: 'categoryToolbox',
  contents: [
    {
      kind: 'category',
      name: 'Events',
      categorystyle: 'events_category',
      contents: [{ kind: 'block', type: 'event_when_start' }],
    },
    {
      kind: 'category',
      name: 'Control',
      categorystyle: 'control_category',
      contents: [
        { kind: 'block', type: 'control_wait' },
        { kind: 'block', type: 'control_repeat' },
        { kind: 'block', type: 'control_forever' },
        { kind: 'block', type: 'control_if' },
        { kind: 'block', type: 'control_if_else' },
        { kind: 'block', type: 'control_wait_until' },
        { kind: 'block', type: 'control_repeat_until' },
        { kind: 'block', type: 'control_if_value' },
        { kind: 'block', type: 'control_if_else_value' },
        { kind: 'block', type: 'logic_compare' },
        { kind: 'block', type: 'logic_and' },
        { kind: 'block', type: 'logic_or' },
        { kind: 'block', type: 'logic_not' },
        { kind: 'block', type: 'log_value' },
        { kind: 'block', type: 'control_stop_all' },
      ],
    },
    {
      kind: 'category',
      name: 'Display',
      categorystyle: 'display_category',
      custom: DISPLAY_CATEGORY_CALLBACK,
    },
    {
      kind: 'category',
      name: 'Media',
      categorystyle: 'media_category',
      contents: [
        { kind: 'block', type: 'media_camera_toggle' },
        { kind: 'block', type: 'media_load_image' },
        { kind: 'block', type: 'media_camera' },
        { kind: 'block', type: 'media_video' },
        { kind: 'block', type: 'media_video_camera' },
      ],
    },
    {
      kind: 'category',
      name: 'Image Processing',
      categorystyle: 'image_category',
      contents: [
        { kind: 'block', type: 'image_rgb' },
        { kind: 'block', type: 'image_grayscale' },
        { kind: 'block', type: 'image_threshold' },
        { kind: 'block', type: 'image_edge' },
        { kind: 'block', type: 'image_invert' },
        { kind: 'block', type: 'image_transparent' },
      ],
    },
    {
      kind: 'category',
      name: 'Segmentation',
      categorystyle: 'segmentation_category',
      contents: [
        { kind: 'block', type: 'seg_chroma_key' },
        { kind: 'block', type: 'seg_blur' },
        { kind: 'block', type: 'seg_erode' },
        { kind: 'block', type: 'seg_dilate' },
        { kind: 'block', type: 'seg_contour' },
        { kind: 'block', type: 'seg_alpha' },
      ],
    },
    {
      kind: 'category',
      name: 'Human / Vision',
      categorystyle: 'humanbody_category',
      contents: [
        { kind: 'block', type: 'hb_analyze_pose' },
        { kind: 'block', type: 'hb_pose_count' },
        { kind: 'block', type: 'hb_pose_x' },
        { kind: 'block', type: 'hb_pose_y' },
        { kind: 'block', type: 'hb_pose_detected' },

        { kind: 'block', type: 'hb_analyze_hand' },
        { kind: 'block', type: 'hb_hand_detected' },
        { kind: 'block', type: 'hb_hand_x' },
        { kind: 'block', type: 'hb_hand_y' },
        { kind: 'block', type: 'hb_finger_count' },
        { kind: 'block', type: 'hb_hand_sign' },
        { kind: 'block', type: 'hb_show_fingers' },
        { kind: 'block', type: 'hb_rock_paper_scissors' },

        { kind: 'block', type: 'hb_analyze_face' },
        { kind: 'block', type: 'hb_face_count' },
        { kind: 'block', type: 'hb_face_x' },
        { kind: 'block', type: 'hb_face_y' },
        { kind: 'block', type: 'hb_face_w' },
        { kind: 'block', type: 'hb_face_h' },
        { kind: 'block', type: 'hb_face_point_x' },
        { kind: 'block', type: 'hb_face_point_y' },
        { kind: 'block', type: 'hb_face_remember' },
        { kind: 'block', type: 'hb_face_clear_memory' },
        { kind: 'block', type: 'hb_face_is_same' },
        { kind: 'block', type: 'hb_face_match' },
      ],
    },
    {
      kind: 'category',
      name: 'SAT',
      categorystyle: 'sat_category',
      contents: [
        { kind: 'block', type: 'sat_map_set_center' },
        { kind: 'block', type: 'sat_map_zoom' },
        { kind: 'block', type: 'sat_map_add_marker' },
        { kind: 'block', type: 'sat_map_clear_markers' },
        { kind: 'block', type: 'sat_map_set_layer' },
        { kind: 'block', type: 'sat_map_opacity' },
        { kind: 'block', type: 'sat_map_cloud_from_stage' },
        { kind: 'block', type: 'sat_map_clear_clouds' },
        { kind: 'block', type: 'sat_weather_fetch' },
        { kind: 'block', type: 'sat_weather_value' },

        { kind: 'block', type: 'sat_cloud_cover_show' },
        { kind: 'block', type: 'sat_cloud_cover_clear' },
        { kind: 'block', type: 'sat_cloud_anim_start' },
        { kind: 'block', type: 'sat_cloud_anim_stop' },
        { kind: 'block', type: 'sat_cloud_satellite_show' },
        { kind: 'block', type: 'sat_cloud_satellite_animate' },
        { kind: 'block', type: 'sat_cloud_satellite_clear' },
        { kind: 'block', type: 'sat_cloud_path_show' },
        { kind: 'block', type: 'sat_cloud_path_clear' },
      ],
    },
    {
      kind: 'category',
      name: 'Model',
      categorystyle: 'model_category',
      contents: [
        { kind: 'block', type: 'model_load' },
        { kind: 'block', type: 'model_predict' },
        { kind: 'block', type: 'model_label' },
        { kind: 'block', type: 'model_label_is' },
        { kind: 'block', type: 'model_confidence' },
        { kind: 'block', type: 'model_confidence_above' },
        { kind: 'block', type: 'model_threshold' },
        { kind: 'block', type: 'model_smooth' },
        { kind: 'block', type: 'spots_find' },
        { kind: 'block', type: 'spots_draw' },
        { kind: 'block', type: 'spots_count' },
        { kind: 'block', type: 'spots_area' },
      ],
    },
    {
      kind: 'category',
      name: 'Object',
      categorystyle: 'object_category',
      contents: [
        { kind: 'block', type: 'object_load' },
        { kind: 'block', type: 'object_detect' },
        { kind: 'block', type: 'object_draw' },
        { kind: 'block', type: 'object_threshold' },
        { kind: 'block', type: 'object_count' },
        { kind: 'block', type: 'object_summary' },
        { kind: 'block', type: 'object_types' },
        { kind: 'block', type: 'object_x' },
        { kind: 'block', type: 'object_y' },
        { kind: 'block', type: 'object_w' },
        { kind: 'block', type: 'object_h' },
        { kind: 'block', type: 'object_confidence' },
        { kind: 'block', type: 'object_label' },
        { kind: 'block', type: 'object_colour' },
        { kind: 'block', type: 'object_signal' },
        { kind: 'block', type: 'object_found' },
        { kind: 'block', type: 'object_crop' },
      ],
    },
  ],
};
