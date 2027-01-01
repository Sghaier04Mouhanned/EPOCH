// Settings > Timer: how long each phase lasts and what starts by itself. The
// strip on top is one whole cycle at these settings, drawn to scale, with a
// dot wherever the timer waits for Start.

import { useId, useState } from 'react';
import type { BrowserApp } from '../app/browser';
import type { TimerSnapshot } from '../app/timerStore';
import { initialState, type Settings } from '../engine/pomodoro';
import { cyclePhases, startsPerCycle } from '../engine/schedule';
import { PHASE_LABEL, formatDuration, formatTime } from './format';
import { SettingsPanel, Switch, useSavedStamp } from './SettingsParts';
import { useWidth } from './useWidth';

interface Length {
  key: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes' | 'longBreakEvery';
  label: string;
  unit: string;
  min: number;
  max: number;
  /** What the minus and plus buttons move by; any whole number can be typed. */
  step: number;
}

const LENGTHS: Length[] = [
  { key: 'focusMinutes', label: 'Focus', unit: 'min', min: 1, max: 180, step: 5 },
  { key: 'shortBreakMinutes', label: 'Short break', unit: 'min', min: 1, max: 60, step: 1 },
  { key: 'longBreakMinutes', label: 'Long break', unit: 'min', min: 1, max: 90, step: 5 },
  { key: 'longBreakEvery', label: 'Long break after', unit: 'sessions', min: 1, max: 12, step: 1 },
];

/** The next round value up or down: 25 to 30, and 27 to 30 or 25. */
export function stepped(value: number, direction: 1 | -1, { min, max, step }: Pick<Length, 'min' | 'max' | 'step'>): number {
  const round = direction > 0 ? Math.floor(value / step) * step : Math.ceil(value / step) * step;
  return Math.min(max, Math.max(min, round + direction * step));
}

export function TimerSettings({ app, snapshot }: { app: BrowserApp; snapshot: TimerSnapshot }) {
  const { settings, state, now } = snapshot;
  const [savedLength, stampLength] = useSavedStamp();
  const [savedAuto, stampAuto] = useSavedStamp();
  const starts = startsPerCycle(settings);
  const toggle = (key: 'autoStartBreaks' | 'autoStartFocus') => () => {
    app.store.updateSettings({ [key]: !settings[key] });
    stampAuto();
  };

  return (
    <>
      <SettingsPanel
        title="Session lengths"
        description={
          state.countdown.status === 'idle'
            ? 'How long each phase lasts, and how many focus sessions come before a long break.'
            : 'The timer that is running keeps its length. Changes apply from the next phase.'
        }
        stamp={savedLength}
      >
        <CyclePreview settings={settings} now={now} />
        <div className="lengths">
          {LENGTHS.map((l) => (
            <LengthField
              key={l.key}
              length={l}
              value={settings[l.key]}
              onChange={(n) => {
                app.store.updateSettings({ [l.key]: n });
                stampLength();
              }}
            />
          ))}
        </div>
      </SettingsPanel>

      <SettingsPanel
        title="Auto-start"
        description={
          starts === 1
            ? 'You press Start once, and the whole cycle runs by itself.'
            : `You press Start ${starts} times a cycle: once to begin, and at every dot above.`
        }
        stamp={savedAuto}
      >
        <Switch
          id="auto-breaks"
          title="Start breaks by themselves"
          description="When a focus session ends, its break begins straight away."
          checked={settings.autoStartBreaks}
          onChange={toggle('autoStartBreaks')}
        />
        <Switch
          id="auto-focus"
          title="Start focus by itself"
          description="When a break ends, the next focus session begins straight away."
          checked={settings.autoStartFocus}
          onChange={toggle('autoStartFocus')}
        />
      </SettingsPanel>
    </>
  );
}

/** One whole cycle at these settings, from now: the blocks to scale, with room and a dot where the timer waits. */
function CyclePreview({ settings, now }: { settings: Settings; now: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const phases = cyclePhases(initialState(settings), settings);
  const total = phases.reduce((sum, p) => sum + p.durationMs, 0);
  const focus = phases.filter((p) => p.phase === 'focus').reduce((sum, p) => sum + p.durationMs, 0);
  const waits = phases.map((p, i) => i > 0 && !(p.phase === 'focus' ? settings.autoStartFocus : settings.autoStartBreaks));
  // A long cycle leaves less room between its blocks, and below six pixels none for a dot.
  const wide = Math.min(12, Math.max(2, (width * 0.25) / Math.max(1, phases.length - 1)));
  const drawn = width - waits.slice(1).reduce((sum, w) => sum + (w ? wide : 2), 0);

  return (
    <figure className="cycle" aria-label="One whole cycle at these settings">
      <figcaption className="cycle-caption num">
        <span>One cycle</span>
        <span>
          {formatDuration(focus)} of focus in {formatDuration(total)}
        </span>
      </figcaption>
      <div ref={ref} className="cycle-strip">
        {phases.map((p, i) => {
          const px = (p.durationMs / total) * drawn;
          const minutes = Math.round(p.durationMs / 60_000);
          const text = px >= 64 ? `${minutes} min` : px >= 12 + 8 * String(minutes).length ? `${minutes}` : '';
          return (
            <span
              key={i}
              className={`cycle-block ${p.phase === 'focus' ? 'block-focus' : 'block-break'}`}
              style={{ flexGrow: p.durationMs, marginLeft: i === 0 ? 0 : waits[i] ? wide : 2 }}
              title={`${PHASE_LABEL[p.phase]} · ${formatDuration(p.durationMs)}`}
            >
              {i > 0 && <i className={`cycle-wait${waits[i] && wide >= 6 ? '' : ' is-off'}`} style={{ left: -wide / 2 }} aria-hidden="true" />}
              {text}
            </span>
          );
        })}
      </div>
      <p className="cycle-caption num">
        <span>{formatTime(now)} if you start now</span>
        <span>
          {formatTime(now + total)}
          {waits.some(Boolean) && ' at the earliest'}
        </span>
      </p>
    </figure>
  );
}

/** A length with minus and plus buttons around a value that can also be typed. */
function LengthField({ length, value, onChange }: { length: Length; value: number; onChange: (n: number) => void }) {
  const id = useId();
  // What is typed, kept apart so a half-typed or out-of-range value can be shown and corrected.
  const [draft, setDraft] = useState<string>();
  const text = draft ?? String(value);
  const n = Number(text);
  const invalid = text === '' || !Number.isInteger(n) || n < length.min || n > length.max;
  const step = (direction: 1 | -1) => {
    setDraft(undefined);
    onChange(stepped(value, direction, length));
  };

  return (
    <div className="length">
      <label htmlFor={id}>{length.label}</label>
      <div className={`stepper length-stepper${invalid ? ' is-invalid' : ''}`}>
        <button type="button" onClick={() => step(-1)} disabled={value <= length.min} aria-label={`${length.label}: less`}>
          −
        </button>
        <span className="length-value num">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={length.min}
            max={length.max}
            step={1}
            value={text}
            style={{ width: `${Math.max(1, text.length)}ch` }}
            onChange={(e) => {
              const typed = e.target.value;
              setDraft(typed);
              const next = Number(typed);
              if (typed !== '' && Number.isInteger(next) && next >= length.min && next <= length.max && next !== value) onChange(next);
            }}
            onFocus={(e) => e.target.select()}
            onBlur={() => setDraft(undefined)}
            aria-invalid={invalid}
            aria-describedby={invalid ? `${id}-error` : undefined}
          />
          <label htmlFor={id} aria-hidden="true">
            {length.unit === 'sessions' && text === '1' ? 'session' : length.unit}
          </label>
        </span>
        <button type="button" onClick={() => step(1)} disabled={value >= length.max} aria-label={`${length.label}: more`}>
          +
        </button>
      </div>
      {invalid && (
        <p id={`${id}-error`} className="field-error">
          From {length.min} to {length.max}. Still using {value}.
        </p>
      )}
    </div>
  );
}
