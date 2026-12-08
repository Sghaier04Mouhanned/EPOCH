// Where Wrapped is found and opened. In December and January the Stats screen
// shows a card for it; #/wrapped opens the story (any time of year, for the
// year so far). Closing returns to Stats.

import type { BrowserApp } from '../app/browser';
import { useWrap } from '../app/useWrap';
import { MIN_WRAP_EPOCHS, wrapYear } from '../stats/wrap';
import { Wrapped } from './Wrapped';

const close = () => {
  location.hash = '#/stats';
};

export function WrappedRoute({ app, now }: { app: BrowserApp; now: number }) {
  const year = wrapYear(now) ?? new Date(now).getFullYear();
  const result = useWrap(app, year, now);

  if (result.status === 'ready' && result.data.wrap) {
    return <Wrapped wrap={result.data.wrap} subjects={result.data.subjects} now={now} onClose={close} />;
  }
  return (
    <div className="wrapped wrap-field-accent" role="dialog" aria-modal="true" aria-label={`Epoch Wrapped ${year}`}>
      <button type="button" className="wrap-close" onClick={close} autoFocus>
        Close
      </button>
      <section className="wrap-card">
        <p className="wrap-kicker">Epoch Wrapped {year}</p>
        <h2 className="wrap-big">
          {result.status === 'loading' ? 'Gathering your year…' : result.status === 'error' ? 'Couldn’t read your history' : 'Not enough yet'}
        </h2>
        {result.status === 'ready' && (
          <p className="wrap-lead">
            Wrapped needs {MIN_WRAP_EPOCHS} completed epochs in {year}. You have {result.data.epochs} so far, so{' '}
            {MIN_WRAP_EPOCHS - result.data.epochs} to go.
          </p>
        )}
      </section>
    </div>
  );
}

/** The Stats card for Wrapped, shown in December and January only. */
export function WrapTeaser({ app, now }: { app: BrowserApp; now: number }) {
  const year = wrapYear(now);
  const result = useWrap(app, year ?? new Date(now).getFullYear(), now);
  if (year === undefined || result.status !== 'ready') return null;
  const ready = Boolean(result.data.wrap);

  return (
    <section className="panel wrap-teaser" aria-labelledby="wrap-teaser-title">
      <div>
        <h2 id="wrap-teaser-title" className="panel-title">
          {ready ? `Your ${year} Wrapped is ready` : `Your ${year} Wrapped is on its way`}
        </h2>
        <p className="wrap-teaser-text">
          {ready
            ? 'Your year in focus: top subjects, your golden hour, your study personality. Only you can see it.'
            : `It opens after ${MIN_WRAP_EPOCHS} completed epochs this year. You have ${result.data.epochs}.`}
        </p>
      </div>
      {ready && (
        <a className="btn btn-primary wrap-teaser-open" href="#/wrapped">
          Open Wrapped
        </a>
      )}
    </section>
  );
}
