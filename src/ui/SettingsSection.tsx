// Building blocks shared by the Settings sections: the label-beside-panel row,
// and the quiet "Saved" stamp that follows each change.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePresence } from './usePresence';

/** A quiet "Saved" stamp that shows for two seconds after each change. */
export function useSavedStamp() {
  const [shown, setShown] = useState(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [
    shown,
    () => {
      setShown(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setShown(false), 2000);
    },
  ] as const;
}

export function Section(props: { id: string; title: string; description: string; stamp?: boolean; children: ReactNode }) {
  const saved = usePresence(Boolean(props.stamp), 200);
  return (
    <section className="settings-row" aria-labelledby={props.id}>
      <div className="settings-label">
        <h2 id={props.id} className="settings-title">
          {props.title}
          {saved.mounted && (
            <span className={`saved${saved.leaving ? ' is-leaving' : ''}`} role="status">
              Saved
            </span>
          )}
        </h2>
        <p>{props.description}</p>
      </div>
      <div className="panel settings-panel">{props.children}</div>
    </section>
  );
}
