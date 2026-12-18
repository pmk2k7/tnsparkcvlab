import { useState } from 'react';
import { Header } from './components/Header';
import { PreviewPane } from './components/PreviewPane';
import { Toasts } from './components/Toasts';
import { WorkspacePane } from './components/WorkspacePane';
import { YoloTrainer } from './components/YoloTrainer';
import { HelpDialog } from './components/HelpDialog';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  const play = new URLSearchParams(window.location.search).get('play') === '1';
  const [mobileTab, setMobileTab] = useState<'blocks' | 'preview'>('blocks');
  return (
    <div className={`app ${play ? 'play-mode' : ''}`}>
      {!play && <Header />}
      {!play && (
        <div className="mobile-tabs" role="tablist" aria-label="Mobile view">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'blocks'}
            className={`mobile-tab ${mobileTab === 'blocks' ? 'active' : ''}`}
            onClick={() => setMobileTab('blocks')}
          >
            Blocks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'preview'}
            className={`mobile-tab ${mobileTab === 'preview' ? 'active' : ''}`}
            onClick={() => setMobileTab('preview')}
          >
            Preview
          </button>
        </div>
      )}
      <main className={`main ${play ? 'play-main' : ''} mobile-show-${mobileTab}`}>
        {/* One page-level heading for screen readers; the visual brand is not a heading. */}
        <h1 className="sr-only">TN SPARK CV Lab</h1>
        <section
          className={`workspace-pane ${play ? 'play-hidden' : ''} ${mobileTab === 'blocks' ? 'mobile-active' : 'mobile-inactive'}`}
          aria-label="Blocks workspace"
          aria-hidden={play}
          style={!play && mobileTab !== 'blocks' ? { display: 'none' } : undefined}
        >
          <ErrorBoundary area="Blocks workspace">
            <WorkspacePane />
          </ErrorBoundary>
          {!play && (
            <p className="workspace-hint">Drag blocks from the palette, then snap them together</p>
          )}
        </section>
        <ErrorBoundary area="Preview">
          <div
            className={`preview-pane-shell ${mobileTab === 'preview' ? 'mobile-active' : 'mobile-inactive'}`}
            style={mobileTab !== 'preview' && !play ? { display: 'none' } : undefined}
          >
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
