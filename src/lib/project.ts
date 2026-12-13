import * as Blockly from 'blockly';
import { roiState, type RoiSnapshot } from './roiTracker';

export type ProjectFile = {
  app: 'tnspark-cvlab';
  version: 1;
  title: string;
  blocks: { [key: string]: unknown };
  /** Regions the student drew with the mouse (optional, newer files only). */
  rois?: RoiSnapshot[];
};

const STORAGE_KEY = 'tnspark.cvlab.project.v1';

export function serialize(workspace: Blockly.Workspace, title: string): ProjectFile {
  return {
    app: 'tnspark-cvlab',
    version: 1,
    title,
    blocks: Blockly.serialization.workspaces.save(workspace) as { [key: string]: unknown },
    rois: roiState.toJSON(),
  };
}

/**
 * Load a project into the workspace.
 * `restoreRois` is false when the project is the browser's own auto-saved copy:
 * the drawn regions already live in their own storage and are always newer, so
 * a slightly stale copy must not overwrite them.
 */
export function applyProject(
  workspace: Blockly.Workspace,
  project: ProjectFile,
  restoreRois = true,
) {
  Blockly.serialization.workspaces.load(project.blocks, workspace);
  // Older project files have no `rois` at all, and an empty list means the
  // project was saved before anything was drawn — neither should replace the
  // regions that are already on the preview.
  const rois = project.rois;
  if (restoreRois && Array.isArray(rois) && rois.length > 0) roiState.restore(rois);
}

export function isProjectFile(value: unknown): value is ProjectFile {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ProjectFile>;
  return candidate.app === 'tnspark-cvlab' && typeof candidate.blocks === 'object';
}

export function saveLocal(project: ProjectFile) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    /* storage may be unavailable in private mode */
  }
}

export function readLocal(): ProjectFile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isProjectFile(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearLocal() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'vision-pipeline'
  );
}

export function downloadProject(project: ProjectFile) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${slugify(project.title)}.cvlab.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------------------- share links ---------------------------- */

function toBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeShare(project: ProjectFile) {
  const bytes = new TextEncoder().encode(JSON.stringify(project));
  return toBase64Url(bytes);
}

export function decodeShare(payload: string): ProjectFile | null {
  try {
    const json = new TextDecoder().decode(fromBase64Url(payload));
    const parsed: unknown = JSON.parse(json);
    return isProjectFile(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function buildShareUrl(project: ProjectFile) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#p=${encodeShare(project)}`;
}

export function readShareFromLocation(): ProjectFile | null {
  const hash = window.location.hash;
  if (!hash.startsWith('#p=')) return null;
  return decodeShare(hash.slice(3));
}
