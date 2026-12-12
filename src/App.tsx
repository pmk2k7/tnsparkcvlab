import { Header } from './components/Header';
import { PreviewPane } from './components/PreviewPane';
import { Toasts } from './components/Toasts';
import { WorkspacePane } from './components/WorkspacePane';
import { YoloTrainer } from './components/YoloTrainer';

export default function App() {
  const play = new URLSearchParams(window.location.search).get('play') === '1';
  return (
    <div className={`app ${play ? 'play-mode' : ''}`}>
      {!play && <Header />}
      <main className={`main ${play ? 'play-main' : ''}`}>
        <section className={`workspace-pane ${play ? 'play-hidden' : ''}`} aria-hidden={play}>
          <WorkspacePane />
          {!play && <p className="workspace-hint">Drag blocks from the palette, then snap them together</p>}
        </section>
        <PreviewPane />
      </main>
      <YoloTrainer />
      <Toasts />
    </div>
  );
}
