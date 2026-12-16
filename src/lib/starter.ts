import * as Blockly from 'blockly';

export function buildStarter(workspace: Blockly.WorkspaceSvg) {
  workspace.clear();

  const start = workspace.newBlock('event_when_start') as Blockly.BlockSvg;
  start.initSvg();
  start.render();
  start.moveBy(40, 40);

  workspace.cleanUp();
  workspace.scrollCenter();
}
