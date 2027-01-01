// Settings > Data: what this browser holds, taking it out as a backup file and
// bringing one in, and deleting the history.

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { BrowserApp } from '../app/browser';
import type { Loadable } from '../app/useDaySessions';
import { latest, type Stored } from '../app/useStored';
import type { Settings } from '../engine/pomodoro';
import { buildBackup, importSessions, parseBackup } from '../storage/backup';
import { formatDuration, plural } from './format';
import { SettingRow, SettingsPanel } from './SettingsParts';

const fileDate = new Intl.DateTimeFormat('en-CA'); // YYYY-MM-DD
const longDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

interface Note {
  text: string;
  failed?: boolean;
}

export function DataSettings({ app, settings, stored }: { app: BrowserApp; settings: Settings; stored: Loadable<Stored> & { reload: () => void } }) {
  return (
    <>
      <StoredHere app={app} settings={settings} stored={stored} />
      <DeleteHistory app={app} stored={stored} />
    </>
  );
}

function StoredHere({ app, settings, stored }: { app: BrowserApp; settings: Settings; stored: Loadable<Stored> & { reload: () => void } }) {
  const data = latest(stored);
  const [note, setNote] = useState<Note>();
  const fileInput = useRef<HTMLInputElement>(null);
  const figure = (value: (d: Stored) => ReactNode) => (data ? value(data) : stored.status === 'error' ? '—' : <span className="skeleton" />);

  const download = () => {
    if (stored.status !== 'ready') return;
    const now = Date.now();
    const { sessions, subjects, plans } = stored.data;
    const name = `epoch-backup-${fileDate.format(now)}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(buildBackup(settings, sessions, subjects, plans, now), null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    // Not at once: some browsers are still reading it.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setNote({ text: `Saved as ${name}, with ${plural(sessions.length, 'session')}.` });
  };

  const bringIn = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (!file) return;
    const text = await file.text().catch(() => undefined);
    if (text === undefined) return setNote({ text: "That file couldn't be opened. Nothing was changed.", failed: true });
    const parsed = parseBackup(text);
    if (!parsed.ok) return setNote({ text: `${parsed.error} Nothing was changed.`, failed: true });
    try {
      const { added, alreadyHere } = await app.inOneStep(async () => {
        await app.subjects.putMany(parsed.subjects);
        await app.plans.putMany(parsed.plans);
        return importSessions(app.sessions, parsed.sessions);
      });
      app.store.updateSettings(parsed.settings);
      app.historyChanged();
      const parts = [
        `Added ${plural(added, 'session')}`,
        alreadyHere && `${alreadyHere} ${alreadyHere === 1 ? 'was' : 'were'} already here`,
        parsed.subjects.length && plural(parsed.subjects.length, 'subject'),
        parsed.plans.length && plural(parsed.plans.length, 'day plan'),
        parsed.skipped && `${plural(parsed.skipped, 'entry', 'entries')} could not be read and ${parsed.skipped === 1 ? 'was' : 'were'} left out`,
      ].filter(Boolean);
      setNote({ text: `${parts.join('; ')}. The timer now uses the lengths in the backup.` });
    } catch {
      setNote({ text: "Couldn't save to this browser's storage. Nothing was imported.", failed: true });
    }
  };

  return (
    <SettingsPanel
      title="Kept in this browser"
      description="Epoch has no account and no server. Download a backup to keep a copy, or to move to another device."
    >
      <dl className="figures stored">
        <div>
          <dt>Sessions</dt>
          <dd className="num">{figure((d) => d.sessions.length)}</dd>
        </div>
        <div>
          <dt>Focus time</dt>
          <dd className="num">{figure((d) => formatDuration(d.sessions.reduce((sum, s) => sum + (s.phase === 'focus' ? s.actualMs : 0), 0)))}</dd>
        </div>
        <div>
          <dt>Subjects</dt>
          <dd className="num">{figure((d) => d.subjects.length)}</dd>
        </div>
        <div>
          <dt>Day plans</dt>
          <dd className="num">{figure((d) => d.plans.length)}</dd>
        </div>
      </dl>
      {stored.status === 'error' && (
        <p className="notice notice-error" role="status">
          Your history couldn't be read from this browser.{' '}
          <button type="button" className="btn-inline" onClick={stored.reload}>
            Try again
          </button>
        </p>
      )}
      <div>
        <SettingRow
          stacks
          title="Download a backup"
          description="One file with all of this and your timer settings."
        >
          <button type="button" className="btn btn-secondary" onClick={download} disabled={stored.status !== 'ready'}>
            Download
          </button>
        </SettingRow>
        <SettingRow
          stacks
          title="Bring in a backup"
          description="Adds the sessions, subjects and plans in an Epoch backup to what is here, and takes its timer settings. Nothing is doubled."
        >
          <button type="button" className="btn btn-secondary" onClick={() => fileInput.current?.click()}>
            Choose file…
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => void bringIn(e)} />
        </SettingRow>
      </div>
      <p className={`notice${note?.failed ? ' notice-error' : ''}`} role="status" hidden={!note}>
        {note?.text}
      </p>
    </SettingsPanel>
  );
}

function DeleteHistory({ app, stored }: { app: BrowserApp; stored: Loadable<Stored> }) {
  const [step, setStep] = useState<'rest' | 'asking' | 'deleting'>('rest');
  const [note, setNote] = useState<Note>();
  const ask = useRef<HTMLButtonElement>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const kept = latest(stored)?.sessions ?? [];
  const count = kept.length;
  const sessions = plural(count, 'session');

  // The button that had the keyboard is gone after an answer: what happened takes it, or the button that asked.
  const answered = useRef(false);
  useEffect(() => {
    if (step !== 'rest' || !answered.current) return;
    answered.current = false;
    (note ? said.current : ask.current)?.focus();
  }, [step, note]);

  const remove = async () => {
    setStep('deleting');
    try {
      await app.sessions.clear();
      app.historyChanged();
      setNote({ text: `Deleted ${sessions}.` });
    } catch {
      setNote({ text: "Couldn't delete them. Nothing was removed.", failed: true });
    }
    answered.current = true;
    setStep('rest');
  };
  const cancel = () => {
    answered.current = true;
    setStep('rest');
  };

  return (
    <SettingsPanel title="Delete history" description="Removes every recorded session from this browser. Subjects, plans, settings and a running timer stay.">
      {step === 'rest' ? (
        <div className="setting-row stacks">
          <p ref={said} tabIndex={-1} className={`setting-desc num${note?.failed ? ' is-failed' : ''}`} role="status">
            {note && (note.failed || !count)
              ? note.text
              : count
                ? `${sessions} recorded since ${longDate.format(kept[0]!.startedAt)}.`
                : stored.status === 'error'
                  ? "Your history couldn't be read, so there is nothing to delete here."
                  : stored.status === 'loading'
                    ? '\u00a0'
                    : 'Nothing recorded yet.'}
          </p>
          <button
            ref={ask}
            type="button"
            className="btn btn-danger"
            disabled={count === 0}
            onClick={() => {
              setNote(undefined);
              setStep('asking');
            }}
          >
            Delete all history…
          </button>
        </div>
      ) : (
        <div className="confirm" role="group" aria-label={`Delete ${sessions}?`} onKeyDown={(e) => e.key === 'Escape' && cancel()}>
          <p>
            This deletes {sessions} for good. It can't be undone, so download a backup first if you might want them back.
          </p>
          <div className="controls">
            <button type="button" className="btn btn-danger" onClick={() => void remove()} disabled={step === 'deleting'}>
              Delete {sessions}
            </button>
            {/* The safe answer has the keyboard first. */}
            <button type="button" className="btn btn-text" autoFocus onClick={cancel}>
              Keep them
            </button>
          </div>
        </div>
      )}
    </SettingsPanel>
  );
}
