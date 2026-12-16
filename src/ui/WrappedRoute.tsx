// Where Wrapped is found and opened. It opens once a year, on 27 December,
// and stays through January: then the Stats screen shows a card for it and
// #/wrapped opens the story. The rest of the year #/wrapped only says when it
// opens. Closing returns to Stats.

import type { BrowserApp } from '../app/browser';
import { useWrap } from '../app/useWrap';
import { MIN_WRAP_EPOCHS, WRAP_OPENS_DAY, wrapYear } from '../stats/wrap';
import { Wrapped } from './Wrapped';

const close = () => {
  location.hash = '#/stats';
};

// Focus Close on open without the keyboard ring, as the story does; Tab still shows it.
const focusQuietly = (el: HTMLButtonElement | null) => el?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);

export function WrappedRoute({ app, now }: { app: BrowserApp; now: number }) {
  const open = wrapYear(now);
  const year = open ?? new Date(now).getFullYear();
  const result = useWrap(app, year, now);

  if (open === undefined) {
    return (
      <div className="wrapped wrap-field-accent" role="dialog" aria-modal="true" aria-label={`Epoch Wrapped ${year}`}>
        <button type="button" className="wrap-close" onClick={close} ref={focusQuietly}>
          Close
        </button>
        <section className="wrap-card">
          <p className="wrap-kicker">Epoch Wrapped {year}</p>
          <h2 className="wrap-big">Opens on {WRAP_OPENS_DAY} December</h2>
          <p className="wrap-lead">Your year in focus arrives once a year. Keep going until then.</p>
        </section>
      </div>
    );
  }
  if (result.status === 'ready' && result.data.wrap) {
    return <Wrapped wrap={result.data.wrap} subjects={result.data.subjects} now={now} onClose={close} />;
  }
  return (
    <div className="wrapped wrap-field-accent" role="dialog" aria-modal="true" aria-label={`Epoch Wrapped ${year}`}>
      <button type="button" className="wrap-close" onClick={close} ref={focusQuietly}>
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

/** The Stats card for Wrapped, shown from 27 December through January only. */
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
