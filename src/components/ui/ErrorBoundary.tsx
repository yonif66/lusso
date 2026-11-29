import React from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    // Log minimal sanitized error marker in console without rendering stack traces in UI
    console.error('Lusso UI boundary caught error:', error.name || 'RenderError');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-ivory px-6 py-20 text-center text-espresso">
          <div className="max-w-md border border-espresso/15 bg-white p-8 shadow-sm">
            <p className="text-xs font-light uppercase tracking-[0.22em] text-gold-muted">
              Lusso Pastry
            </p>
            <h1 className="mt-3 font-display text-3xl font-normal uppercase tracking-[0.06em] text-espresso">
              Something Went Wrong
            </h1>
            <p className="mt-3 text-sm font-extralight leading-relaxed text-espresso-soft">
              An unexpected display issue occurred. Reload the page or return to the homepage to
              continue browsing.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="lusso-tap inline-flex min-h-[44px] items-center gap-2 bg-espresso px-5 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-ivory transition-colors hover:bg-crimson"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reload Page</span>
              </button>
              <a
                href="/"
                className="lusso-tap inline-flex min-h-[44px] items-center border border-espresso/25 px-5 py-2.5 text-xs font-light uppercase tracking-[0.16em] text-espresso transition-colors hover:border-espresso"
              >
                Homepage
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
