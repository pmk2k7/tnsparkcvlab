import * as Blockly from 'blockly';

export const DISPLAY_CATEGORY_CALLBACK = 'CVLAB_DISPLAY';

/**
 * Show category flyout. Besides the drawing / text blocks it also holds the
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
          ...block.inputs,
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
    { kind: 'block', type: 'display_measure' },
    { kind: 'block', type: 'display_measure_objects' },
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
        { kind: 'block', type: 'control_if_else_value' },
        { kind: 'block', type: 'control_wait_until_value' },
        { kind: 'block', type: 'control_repeat_until_value' },
        { kind: 'block', type: 'logic_condition' },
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
      name: 'Show',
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
        { kind: 'label', text: 'Color & tone' },
        { kind: 'block', type: 'image_rgb' },
        { kind: 'block', type: 'image_brightness_contrast' },
        { kind: 'block', type: 'image_hsv' },
        { kind: 'block', type: 'image_lab' },
        { kind: 'block', type: 'image_false_color' },
        { kind: 'block', type: 'image_compare' },
        { kind: 'block', type: 'image_profile' },
        { kind: 'label', text: 'Convert & enhance' },
        { kind: 'block', type: 'image_grayscale' },
        { kind: 'block', type: 'image_histogram' },
        { kind: 'block', type: 'image_threshold' },
        { kind: 'label', text: 'Edges & effects' },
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
        { kind: 'block', type: 'seg_color_mask' },
        { kind: 'block', type: 'seg_blur' },
        { kind: 'block', type: 'seg_erode' },
        { kind: 'block', type: 'seg_dilate' },
        { kind: 'block', type: 'seg_morphology' },
        { kind: 'block', type: 'seg_remove_small' },
        { kind: 'block', type: 'seg_contour' },
        { kind: 'block', type: 'seg_alpha' },
      ],
    },
    {
      kind: 'category',
      name: 'Classify',
      categorystyle: 'model_category',
      contents: [
        { kind: 'block', type: 'model_load' },
        { kind: 'block', type: 'model_predict' },
        { kind: 'block', type: 'model_value' },
      ],
    },
    {
      kind: 'category',
      name: 'Object',
      categorystyle: 'object_category',
      contents: [
        // Classical computer vision first: colour / dark / bright region
        // finding and the regions the student draws by mouse. None of these
        // needs a trained model.
        { kind: 'label', text: 'Classic' },
        { kind: 'block', type: 'spots_find' },
        { kind: 'block', type: 'spots_value' },
        { kind: 'block', type: 'roi_track' },
        { kind: 'block', type: 'roi_value' },
        { kind: 'sep' },
        { kind: 'label', text: 'Manual box & overlap' },
        { kind: 'block', type: 'box_manual' },
        { kind: 'block', type: 'box_overlap_show' },
        { kind: 'block', type: 'box_overlap_value' },
        { kind: 'sep' },
        { kind: 'label', text: 'Count' },
        { kind: 'block', type: 'counter_zone' },
        { kind: 'block', type: 'counter_reset' },
        { kind: 'block', type: 'counter_count' },
        { kind: 'block', type: 'smart_tracking' },
        { kind: 'sep' },
        // Deep-learning detectors come after the classic tools.
        { kind: 'label', text: 'Train' },
        { kind: 'button', text: 'Train YOLO', callbackkey: 'CVLAB_TRAIN_YOLO' },
        { kind: 'label', text: 'Detect' },
        { kind: 'block', type: 'object_load' },
        { kind: 'block', type: 'object_detect' },
        { kind: 'block', type: 'object_classify' },
        { kind: 'block', type: 'object_value' },
        { kind: 'block', type: 'object_class_count' },
        { kind: 'block', type: 'object_crop' },
      ],
    },
    {
      kind: 'category',
      name: 'Human',
      categorystyle: 'humanbody_category',
      contents: [
        { kind: 'label', text: 'Analyze' },
        { kind: 'block', type: 'hb_analyze' },
        { kind: 'label', text: 'Read results' },
        { kind: 'block', type: 'hb_value' },
        { kind: 'block', type: 'hb_point' },
        { kind: 'label', text: 'Face memory' },
        { kind: 'block', type: 'hb_face_remember' },
        { kind: 'block', type: 'hb_face_clear_memory' },
        { kind: 'label', text: 'Activities' },
        { kind: 'block', type: 'hb_show_fingers' },
        { kind: 'block', type: 'hb_rock_paper_scissors' },
      ],
    },
    {
      kind: 'category',
      name: 'SAT',
      categorystyle: 'sat_category',
      contents: [
        { kind: 'label', text: 'Map' },
        { kind: 'block', type: 'sat_map_set_center' },
        { kind: 'block', type: 'sat_map_view' },
        { kind: 'block', type: 'sat_map_fit_india' },
        { kind: 'block', type: 'sat_marker' },
        { kind: 'block', type: 'sat_stage_clouds' },
        { kind: 'label', text: 'Weather' },
        { kind: 'block', type: 'sat_weather_fetch' },
        { kind: 'block', type: 'sat_weather_value' },
        { kind: 'block', type: 'sat_wind_overlay' },
        { kind: 'label', text: 'Clouds & Radar' },
        { kind: 'block', type: 'sat_clouds' },
        { kind: 'block', type: 'sat_satellite' },
        { kind: 'block', type: 'sat_radar' },
        { kind: 'block', type: 'sat_cloud_path' },
      ],
    },
    {
      kind: 'category',
      name: 'SPC',
      categorystyle: 'spc_category',
      contents: [
        { kind: 'label', text: 'NASA & ISRO Images' },
        { kind: 'block', type: 'spc_load_image' },
        { kind: 'block', type: 'spc_upload_file' },
        { kind: 'block', type: 'spc_image_info' },
        { kind: 'label', text: 'Discovery & Blink' },
        { kind: 'block', type: 'spc_find_stars' },
        { kind: 'block', type: 'spc_find_trails' },
        { kind: 'block', type: 'spc_compare_frames' },
        { kind: 'label', text: 'Photometry & Light' },
        { kind: 'block', type: 'spc_aperture_photometry' },
        { kind: 'block', type: 'spc_light_curve' },
        { kind: 'block', type: 'spc_line_slice' },
        { kind: 'block', type: 'spc_radial_profile' },
        { kind: 'block', type: 'spc_temp_card' },
        { kind: 'label', text: 'Enhance & Stack' },
        { kind: 'block', type: 'spc_enhance' },
        { kind: 'block', type: 'spc_stack_images' },
        { kind: 'block', type: 'spc_remove_background' },
        { kind: 'label', text: 'Measure & Notes' },
        { kind: 'block', type: 'spc_scale_distance' },
        { kind: 'block', type: 'spc_annotate' },
        { kind: 'block', type: 'spc_analysis_value' },
        { kind: 'label', text: 'Live Space Data' },
        { kind: 'block', type: 'spc_fetch_data' },
        { kind: 'block', type: 'spc_data_value' },
        { kind: 'label', text: 'Report & Settings' },
        { kind: 'block', type: 'spc_export_report' },
        { kind: 'block', type: 'spc_set_api_key' },
      ],
    },
  ],
};
