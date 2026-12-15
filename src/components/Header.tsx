import { useRef } from 'react';
import {
  applyProject,
  buildShareUrl,
  downloadProject,
  isProjectFile,
  saveLocal,
  serialize,
} from '../lib/project';
import { exportRaspberryPiPython } from '../lib/piExport';
import { buildStarter } from '../lib/starter';
import { useLab } from '../lib/store';

export function Header() {
  const workspace = useLab((s) => s.workspace);
  const title = useLab((s) => s.title);
  const setTitle = useLab((s) => s.setTitle);
  const notify = useLab((s) => s.notify);
  const setShowHelp = useLab((s) => s.setShowHelp);
  const fileRef = useRef<HTMLInputElement>(null);

  const commitTitle = (value: string) => {
    setTitle(value);
    if (workspace) saveLocal(serialize(workspace, value));
  };

  const handleNew = () => {
    if (!workspace) return;
    buildStarter(workspace);
    commitTitle('My vision pipeline');
    notify('Started a new pipeline');
  };

  const handleExport = () => {
    if (!workspace) return;
    downloadProject(serialize(workspace, title));
    notify('Project file downloaded');
  };

  const handleShare = async () => {
    if (!workspace) return;
    const url = buildShareUrl(serialize(workspace, title));
    try {
      await navigator.clipboard.writeText(url);
      notify('Share link copied to the clipboard');
    } catch {
      notify('Copy this link: ' + url, 8000);
    }
  };

  const handleExportPi = () => {
    if (!workspace) return;
    const code = exportRaspberryPiPython(workspace);
    const blob = new Blob([code], { type: 'text/x-python;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'main.py';
    a.click();
    URL.revokeObjectURL(a.href);
    notify('main.py downloaded. Copy to Raspberry Pi and run: python3 main.py', 8000);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file || !workspace) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isProjectFile(parsed)) throw new Error('Not a CV Lab project file');
      workspace.clear();
      applyProject(workspace, parsed);
      workspace.clearUndo();
      commitTitle(parsed.title || 'Imported pipeline');
      notify('Project imported');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not read that file');
    }
  };

  return (
    <header className="header">
      <div className="brand">
        <span className="brand-mark">TN</span>
        <span className="brand-text">
          <span className="brand-spark">SPARK</span>
          <span className="brand-sub">CV Lab</span>
        </span>
      </div>

      <div className="title-wrap">
        <input
          className="title-input"
          value={title}
          spellCheck={false}
          aria-label="Project name"
          onChange={(event) => commitTitle(event.target.value)}
        />
      </div>

      <div className="header-actions">
        <button type="button" className="btn ghost" onClick={handleNew}>
          New
        </button>
        <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>
          Import
        </button>
        <button type="button" className="btn ghost" onClick={handleExport}>
          Export
        </button>
        <button type="button" className="btn ghost" onClick={handleExportPi} title="Download Raspberry Pi Python (main.py)">
          Pi Python
        </button>
        <button type="button" className="btn ghost help-btn" onClick={() => setShowHelp(true)} aria-label="Open help guide">
          ? Help
        </button>
        <button type="button" className="btn primary" onClick={handleShare}>
          Share
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            void handleImport(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
    </header>
  );
}
