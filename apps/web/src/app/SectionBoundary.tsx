import { Component, type ReactNode } from 'react';

interface SectionBoundaryProps {
  name: string;
  fallback: ReactNode;
  children: ReactNode;
}

interface SectionBoundaryState {
  failed: boolean;
}

/** Keeps one section from blanking the page. The fallback is shown in its place. */
export class SectionBoundary extends Component<SectionBoundaryProps, SectionBoundaryState> {
  override state: SectionBoundaryState = { failed: false };

  static getDerivedStateFromError(): SectionBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    console.error(`${this.props.name} failed to render`, error);
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
