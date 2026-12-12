import * as Blockly from 'blockly';

export function buildStarter(workspace: Blockly.WorkspaceSvg) {
  workspace.clear();

  const start = workspace.newBlock('event_when_start') as Blockly.BlockSvg;
  start.initSvg();
  start.render();

  const load = workspace.newBlock('media_load_image') as Blockly.BlockSvg;
  load.initSvg();
  load.render();
  start.nextConnection?.connect(load.previousConnection!);

  const grayscale = workspace.newBlock('image_grayscale') as Blockly.BlockSvg;
  grayscale.initSvg();
  grayscale.render();
  load.nextConnection?.connect(grayscale.previousConnection!);

  workspace.cleanUp();
  workspace.scrollCenter();
}
