// Where Wrapped is found and opened. It opens once a year, on 27 December,
// and stays through January: then the Stats screen shows a card for it and
// #/wrapped opens the story. The rest of the year #/wrapped only says when it
// opens. Closing returns to Stats.

import type { BrowserApp } from '../app/browser';
import { useWrap } from '../app/useWrap';
import type { Stored } from '../app/useStored';
import { MIN_WRAP_EPOCHS, wrapEpochs, wrapYear } from '../stats/wrap';
import { yearDays, yearWeeks } from '../stats/year';
import { closeWrapped as close } from './route';
import { Wrapped, WrapScreen } from './Wrapped';
import { YearRing } from './WrappedArt';
import { wrapOpens } from './WrappedCards';

/** A screen with only words: loading, closed for the year, too little to tell. */
function Message(props: { year: number; title: string; children?: string }) {
  return (
    <WrapScreen label={`Epoch Wrapped ${props.year}`} field="accent" onClose={close}>
      <section className="wrap-card is-message">
        <h2>
          <span className="wrap-say">Epoch Wrapped {props.year} </span>
          <span className="wrap-big is-long">{props.title}</span>
        </h2>
        {props.children && <p className="wrap-lead">{props.children}</p>}
      </section>
    </WrapScreen>
  );
}

export function WrappedRoute({ app, now }: { app: BrowserApp; now: number }) {
  const open = wrapYear(now);
  const year = open ?? new Date(now).getFullYear();
  const result = useWrap(app, year, now);

  if (open === undefined) {
    return (
      <Message year={year} title={`Opens on ${wrapOpens}`}>
        Your year in focus, told once a year. Until then, Stats has every day of it.
      </Message>
    );
  }
  if (result.status === 'loading') return <Message year={year} title="Gathering your year…" />;
  if (result.status === 'error') return <Message year={year} title="Your history couldn’t be read">Close this and open it again to retry. Nothing was lost.</Message>;
  const { wrap, shape, epochs, subjects } = result.data;
  if (wrap && shape) return <Wrapped wrap={wrap} year={shape} subjects={subjects} now={now} onClose={close} />;
  return (
    <Message year={year} title="Too little to tell">
      {new Date(now).getFullYear() > year
        ? `Wrapped needs ${MIN_WRAP_EPOCHS} finished epochs, and ${year} ended with ${epochs}. The next one opens on ${wrapOpens}.`
        : `Wrapped needs ${MIN_WRAP_EPOCHS} finished epochs. You have ${epochs} in ${year}, so ${MIN_WRAP_EPOCHS - epochs} to go.`}
    </Message>
  );
}

/** The Stats card for Wrapped, shown from 27 December through January only. */
export function WrapTeaser({ data, now }: { data: Stored; now: number }) {
  const year = wrapYear(now);
  if (year === undefined) return null;
  const epochs = wrapEpochs(data.sessions, year);
  const ready = epochs >= MIN_WRAP_EPOCHS;
  // Once the year is over nothing can be added to it, so there is nothing to wait for.
  if (!ready && new Date(now).getFullYear() > year) return null;

  // At this size a ring has room for about sixty rays.
  const days = ready ? yearDays(data.sessions, year, now) : [];

  return (
    <section className="panel wrap-teaser" aria-labelledby="wrap-teaser-title">
      {ready && <YearRing days={days.length > 60 ? yearWeeks(days) : days} subjects={new Map(data.subjects.map((s) => [s.id, s]))} />}
      <div>
        <h2 id="wrap-teaser-title" className="panel-title">
          {ready ? `Your ${year} Wrapped is ready` : `Your ${year} Wrapped is almost here`}
        </h2>
        <p className="wrap-teaser-text">
          {ready
            ? `${epochs} epochs, told as a story. Only you can see it.`
            : `It opens at ${MIN_WRAP_EPOCHS} finished epochs. You have ${epochs}, with the year still running.`}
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
