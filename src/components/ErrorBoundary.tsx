import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureException } from '../lib/telemetry';

type Props = {
  children: ReactNode;
  /** Rendered instead of the crashed subtree. Receives the error and a reset fn. */
  fallback?: (error: Error, reset: () => void) => ReactNode;
  /** Label used in the log/UI so a teacher can tell which pane broke. */
  area?: string;
};

type State = { error: Error | null };

/**
 * Keeps one broken pane (preview, workspace, trainer…) from blanking the
 * whole app. Mirrors React's documented error-boundary pattern.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the message visible for the user and structured for the console.
    console.error(`[CV Lab] ${this.props.area ?? 'UI'} crashed:`, error, info.componentStack);
    captureException(error, {
      area: this.props.area ?? 'UI',
      componentStack: info.componentStack ?? '',
    });
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);

    return (
      <div className="error-boundary" role="alert">
        <p className="error-boundary-title">
          {this.props.area ? `${this.props.area} ` : ''}has stopped responding.
        </p>
        <p className="error-boundary-msg">{error.message}</p>
        <div className="error-boundary-actions">
          <button type="button" className="btn" onClick={this.reset}>
            Try again
          </button>
          <button type="button" className="btn ghost" onClick={() => window.location.reload()}>
            Reload the lab
          </button>
        </div>
      </div>
    );
  }
}
