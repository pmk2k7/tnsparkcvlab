import { Header } from './components/Header';
import { PreviewPane } from './components/PreviewPane';
import { Toasts } from './components/Toasts';
import { WorkspacePane } from './components/WorkspacePane';
import { YoloTrainer } from './components/YoloTrainer';
import { HelpDialog } from './components/HelpDialog';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  const play = new URLSearchParams(window.location.search).get('play') === '1';
  return (
    <div className={`app ${play ? 'play-mode' : ''}`}>
      {!play && <Header />}
      <main className={`main ${play ? 'play-main' : ''}`}>
        {/* One page-level heading for screen readers; the visual brand is not a heading. */}
        <h1 className="sr-only">TN SPARK CV Lab</h1>
        <section
          className={`workspace-pane ${play ? 'play-hidden' : ''}`}
          aria-label="Blocks workspace"
          aria-hidden={play}
        >
          <ErrorBoundary area="Blocks workspace">
            <WorkspacePane />
          </ErrorBoundary>
          {!play && (
            <p className="workspace-hint">Drag blocks from the palette, then snap them together</p>
          )}
        </section>
        <ErrorBoundary area="Preview">
          <div className="preview-pane-shell">
            <PreviewPane />
          </div>
        </ErrorBoundary>
      </main>
      <ErrorBoundary area="YOLO trainer">
        <YoloTrainer />
      </ErrorBoundary>
      <HelpDialog />
      <Toasts />
    </div>
  );
}
