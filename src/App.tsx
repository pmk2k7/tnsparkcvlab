import { Header } from './components/Header';
import { PreviewPane } from './components/PreviewPane';
import { Toasts } from './components/Toasts';
import { WorkspacePane } from './components/WorkspacePane';

export default function App() {
  return (
    <div className="app">
      <Header />
      <main className="main">
        <section className="workspace-pane">
          <WorkspacePane />
          <p className="workspace-hint">Drag blocks from the palette, then snap them together</p>
        </section>
        <PreviewPane />
      </main>
      <Toasts />
    </div>
  );
}
