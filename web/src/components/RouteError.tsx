import { Link, useRouteError } from "react-router-dom";

/**
 * The router's `errorElement`. Without one, React Router rethrows and the whole app
 * unmounts to a blank page — the user loses their place, their filter, and any
 * half-written issue, with nothing on screen to explain it or to click.
 *
 * This is deliberately a route-level boundary rather than a single boundary around
 * the app: it resets when the user navigates, so one broken screen leaves the rest of
 * the tracker usable.
 */
export function RouteError() {
  const error = useRouteError();
  const message =
    error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";

  return (
    <div className="px-4 py-16 md:px-9">
      <div className="o-state o-state--error mx-auto" role="alert">
        <span className="o-state__glyph" aria-hidden="true">
          ■
        </span>
        <h1 className="o-state__title">This page hit an error</h1>
        <p className="o-state__body">The rest of the tracker is still working — go back, or reload to try this page again.</p>
        <div className="o-state__actions">
          <Link to="/" className="o-btn o-btn--secondary">
            Go to dashboard
          </Link>
          <button type="button" onClick={() => window.location.reload()} className="o-btn o-btn--quiet">
            Reload
          </button>
        </div>
        <details className="o-disclosure o-disclosure--plain">
          <summary>Show details</summary>
          <div className="o-disclosure__body">
            <pre className="o-caption m-0 whitespace-pre-wrap break-words">{message}</pre>
          </div>
        </details>
      </div>
    </div>
  );
}
