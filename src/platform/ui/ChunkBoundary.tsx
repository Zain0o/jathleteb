import { Component } from "react";
import type { ReactNode } from "react";

/**
 * Catches a failed on-demand screen (for example an old chunk removed by a
 * newer deploy, or a dropped connection) so the rest of the learning area
 * stays usable and the visitor gets a clear way to recover.
 */
export class ChunkBoundary extends Component<
  { children: ReactNode; standalone?: boolean },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const message = (
      <>
        <h1>THIS SCREEN COULDN’T LOAD.</h1>
        <span>
          Check your connection, then reload the page to get the latest version.
        </span>
      </>
    );
    return this.props.standalone ? (
      <div className="learning-boot" role="alert">
        <div className="learning-boot-content">
          {message}
          <button
            type="button"
            className="button button-primary chunk-reload"
            onClick={() => location.reload()}
          >
            Reload page
          </button>
        </div>
      </div>
    ) : (
      <div className="academy-empty" role="alert">
        <h1>THIS SCREEN COULDN’T LOAD.</h1>
        <p>
          Check your connection, then reload the page to get the latest version.
        </p>
        <button
          type="button"
          className="academy-secondary"
          onClick={() => location.reload()}
        >
          Reload page
        </button>
      </div>
    );
  }
}
