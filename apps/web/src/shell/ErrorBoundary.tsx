import { Component, type ErrorInfo, type ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReload?: () => void;
}

interface ErrorBoundaryState {
  failed: boolean;
}

const reloadPage = () => window.location.reload();

/**
 * Catches render errors anywhere below it, so one failing feature shows a message instead of a
 * blank page. The details go to the console; the page shows no stack trace or internal text.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Render error caught by ErrorBoundary', error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.failed) {
      return this.props.children;
    }

    return (
      <section className={styles.panel} role="alert">
        <p className={styles.label}>Something went wrong</p>
        <h1 className={styles.title}>This page could not be shown.</h1>
        <p className={styles.detail}>Reloading the page usually fixes it.</p>
        <button type="button" className={styles.button} onClick={this.props.onReload ?? reloadPage}>
          Reload the page
        </button>
      </section>
    );
  }
}
