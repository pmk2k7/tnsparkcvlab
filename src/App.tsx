import { Header } from './components/Header';
import { PreviewPane } from './components/PreviewPane';
import { Toasts } from './components/Toasts';
import { WorkspacePane } from './components/WorkspacePane';
import { YoloTrainer } from './components/YoloTrainer';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  const play = new URLSearchParams(window.location.search).get('play') === '1';
  return (
    <div className={`app ${play ? 'play-mode' : ''}`}>
      {!play && <Header />}
      <main className={`main ${play ? 'play-main' : ''}`}>
        <section className={`workspace-pane ${play ? 'play-hidden' : ''}`} aria-hidden={play}>
          <ErrorBoundary area="Blocks workspace">
            <WorkspacePane />
          </ErrorBoundary>
          {!play && (
            <p className="workspace-hint">Drag blocks from the palette, then snap them together</p>
          )}
        </section>
        <ErrorBoundary area="Preview">
          <PreviewPane />
        </ErrorBoundary>
      </main>
      <ErrorBoundary area="YOLO trainer">
        <YoloTrainer />
      </ErrorBoundary>
      <Toasts />
    </div>
  );
}
