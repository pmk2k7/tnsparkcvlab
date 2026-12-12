import { useEffect, useRef } from 'react';
import * as Blockly from 'blockly';
import { milkTheme, CATEGORY_COLORS } from '../lib/theme';
import {
  toolbox,
  DISPLAY_CATEGORY_CALLBACK,
  displayFlyoutItems,
} from '../lib/toolbox';
import { refreshMediaFields, refreshModelFields } from '../lib/blocks';
import { loadGallerySamples, onSamplesChanged } from '../lib/samples';
import { loadModelGallery, onModelsChanged } from '../lib/models';
import { applyProject, readLocal, readShareFromLocation, saveLocal, serialize } from '../lib/project';
import { queueProject } from '../lib/pairing';
import { useLab } from '../lib/store';

function decorateToolbox(workspace: Blockly.WorkspaceSvg) {
  const root = workspace.getInjectionDiv();
  const apply = () => {
    const categories = root.querySelectorAll<HTMLElement>('.blocklyToolboxCategory');
    categories.forEach((element, index) => {
      element.style.setProperty('--cat', CATEGORY_COLORS[index] ?? '#9AA3AE');
    });
  };
  apply();
  requestAnimationFrame(apply);
}

/** Nudge any blocks that are hidden underneath the open flyout back into view. */
function revealWorkspace(workspace: Blockly.WorkspaceSvg) {
  const host = workspace.getInjectionDiv();
  const flyout = host.querySelector<HTMLElement>('.blocklyFlyout');
  const tops = workspace.getTopBlocks(true);
  if (!flyout || !tops.length) return;

  const hostRect = host.getBoundingClientRect();
  const flyRect = flyout.getBoundingClientRect();
  if (flyRect.width < 2) return;

  let minLeft = Infinity;
  let minTop = Infinity;
  for (const block of tops) {
    const rect = block.getSvgRoot().getBoundingClientRect();
    minLeft = Math.min(minLeft, rect.left);
    minTop = Math.min(minTop, rect.top);
  }
  if (!Number.isFinite(minLeft)) return;

  const dx = Math.max(0, flyRect.right + 44 - minLeft);
  const dy = Math.max(0, hostRect.top + 44 - minTop);
  if (dx === 0 && dy === 0) return;

  for (const block of tops) {
    block.moveBy(dx, dy);
  }
}

export function WorkspacePane() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const workspace = Blockly.inject(host, {
      toolbox,
      theme: milkTheme,
      renderer: 'zelos',
      grid: { spacing: 26, length: 1, colour: '#DCD3C1', snap: true },
      zoom: {
        controls: false,
        wheel: false,
        startScale: 1,
        maxScale: 1.8,
        minScale: 0.4,
        scaleSpeed: 1.1,
        pinch: true,
      },
      move: { scrollbars: true, drag: true, wheel: true },
      trashcan: false,
      sounds: false,
      horizontalLayout: false,
    });

    workspace.registerToolboxCategoryCallback(DISPLAY_CATEGORY_CALLBACK, (target) =>
      displayFlyoutItems(target),
    );
    workspace.registerButtonCallback('CVLAB_TRAIN_YOLO', () => {
      useLab.getState().setShowTrainer(true);
    });

    decorateToolbox(workspace);
    const store = useLab.getState();
    store.setWorkspace(workspace);

    const flyout = workspace.getFlyout();
    if (flyout) flyout.autoClose = false;

    workspace.getToolbox()?.selectItemByPosition(0);

    const shared = readShareFromLocation();
    const project = shared ?? readLocal();
    if (project) {
      try {
        applyProject(workspace, project);
        store.setTitle(project.title || 'My vision pipeline');
      } catch {
        workspace.clear();
      }
    } else {
      workspace.clear();
    }
    workspace.clearUndo();

    requestAnimationFrame(() => {
      Blockly.svgResize(workspace);
      workspace.scrollCenter();
      revealWorkspace(workspace);
    });

    let saveTimer = 0;
    const onChange = (event: Blockly.Events.Abstract) => {
      if (event.isUiEvent) return;
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        const project = serialize(workspace, useLab.getState().title);
        saveLocal(project);
        queueProject(project);
      }, 400);
    };
    workspace.addChangeListener(onChange);

    const unsubscribeSamples = onSamplesChanged(() => refreshMediaFields(workspace));
    const unsubscribeModels = onModelsChanged(() => refreshModelFields(workspace));

    // Load the packaged gallery once so saved projects that point at a sample
    // picture or video keep their selection after a reload.
    void loadGallerySamples().then(() => refreshMediaFields(workspace));

    // Same for the model list: a saved model URL must resolve to its name.
    void loadModelGallery().then(() => refreshModelFields(workspace));

    const observer = new ResizeObserver(() => Blockly.svgResize(workspace));
    observer.observe(host);

    return () => {
      window.clearTimeout(saveTimer);
      observer.disconnect();
      unsubscribeSamples();
      unsubscribeModels();
      workspace.removeChangeListener(onChange);
      workspace.dispose();
      store.setWorkspace(null);
    };
  }, []);

  return <div className="blockly-host" ref={hostRef} />;
}
