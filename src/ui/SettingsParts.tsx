// Building blocks shared by the parts of Settings: a panel that heads each
// group, the quiet "Saved" stamp that follows a change, an on/off row, and
// options shown as pictures of what they do.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { radioKeys } from './radioKeys';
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

export function SettingsPanel(props: { title: string; description?: ReactNode; stamp?: boolean; children: ReactNode }) {
  const saved = usePresence(Boolean(props.stamp), 200);
  const id = `settings-${props.title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <section className="panel settings-panel" aria-labelledby={id}>
      <header className="settings-head">
        <h2 id={id} className="settings-title">
          {props.title}
        </h2>
        {/* Always there, so a screen reader hears the word arrive. */}
        <span className={`saved${saved.leaving ? ' is-leaving' : ''}`} role="status">
          {saved.mounted && 'Saved'}
        </span>
        {props.description && <p className="settings-desc">{props.description}</p>}
      </header>
      {props.children}
    </section>
  );
}

/** A name and what it means on the left, its control on the right. A button goes under them on a phone (`stacks`). */
export function SettingRow(props: { title: ReactNode; description: ReactNode; stacks?: boolean; children: ReactNode }) {
  return (
    <div className={props.stacks ? 'setting-row stacks' : 'setting-row'}>
      <div>
        <p className="setting-name">{props.title}</p>
        <p className="setting-desc">{props.description}</p>
      </div>
      <div className="setting-controls">{props.children}</div>
    </div>
  );
}

export function Switch(props: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  /** Another control beside the switch. */
  extra?: ReactNode;
}) {
  return (
    <SettingRow
      title={<label htmlFor={props.id}>{props.title}</label>}
      description={<span id={`${props.id}-desc`}>{props.description}</span>}
    >
      {props.extra}
      <input
        id={props.id}
        type="checkbox"
        role="switch"
        className="switch"
        checked={props.checked}
        disabled={props.disabled}
        onChange={props.onChange}
        aria-describedby={`${props.id}-desc`}
      />
    </SettingRow>
  );
}

/** Options as pictures of what each one does, one of them chosen. */
export function PictureChoice<T extends string>(props: {
  label: string;
  options: readonly { value: T; label: string; note?: string; picture: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="choices" role="radiogroup" aria-label={props.label} data-count={props.options.length} onKeyDown={radioKeys}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          className="choice"
          aria-checked={o.value === props.value}
          tabIndex={o.value === props.value ? 0 : -1}
          onClick={() => o.value !== props.value && props.onChange(o.value)}
        >
          <span className="choice-picture" aria-hidden="true">
            {o.picture}
          </span>
          <span className="choice-name">{o.label}</span>
          {o.note && <span className="choice-note">{o.note}</span>}
        </button>
      ))}
    </div>
  );
}
