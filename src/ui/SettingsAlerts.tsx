// Settings > Alerts: the sound and the notification when a phase ends, and
// what the notification says at the lengths chosen.

import { useState, useSyncExternalStore } from 'react';
import { notifyStatus, playRing, type NotifyStatus } from '../alerts/browser';
import { alertMessage } from '../alerts/logic';
import type { BrowserApp } from '../app/browser';
import { phaseDurationMs, type Phase, type PomodoroState, type SessionRecord, type Settings } from '../engine/pomodoro';
import { SettingsPanel, Switch, useSavedStamp } from './SettingsParts';

const NOTIFY_HELP: Record<NotifyStatus, string> = {
  default: 'Shown when Epoch is in the background. Your browser asks for permission the first time.',
  granted: 'Shown when Epoch is in the background, or when the sound could not play.',
  denied: 'Blocked for this site in your browser. Allow notifications in the site settings (the icon left of the address), then turn this on.',
  unsupported: "This browser can't show notifications from a web page. On iPhone, add Epoch to the Home Screen first.",
};

export function AlertSettings({ app, settings }: { app: BrowserApp; settings: Settings }) {
  const prefs = useSyncExternalStore(app.alertPrefs.subscribe, app.alertPrefs.get);
  const [status, setStatus] = useState<NotifyStatus>(notifyStatus);
  const [silent, setSilent] = useState(false);
  const [saved, stamp] = useSavedStamp();
  const blocked = status === 'denied' || status === 'unsupported';

  const toggleNotify = async () => {
    if (prefs.notify && status === 'granted') {
      app.alertPrefs.set({ notify: false });
      stamp();
      return;
    }
    const permission = status === 'default' ? await Notification.requestPermission() : status;
    setStatus(permission);
    if (permission === 'granted') {
      app.alertPrefs.set({ notify: true });
      stamp();
    }
  };

  return (
    <SettingsPanel title="Alerts" description="How Epoch tells you a phase is over. Only one open tab does, however many you have." stamp={saved}>
      <div>
        <Switch
          id="alert-sound"
          title="Play a sound"
          description={silent ? "Your browser didn't let it play. Check that this tab isn't muted." : 'A single bell ring when focus or a break ends.'}
          checked={prefs.sound}
          onChange={() => {
            app.alertPrefs.set({ sound: !prefs.sound });
            stamp();
          }}
          extra={
            <button type="button" className="btn btn-secondary btn-small" aria-label="Play the sound" onClick={() => void playRing().then((heard) => setSilent(!heard))}>
              Play
            </button>
          }
        />
        <Switch
          id="alert-notify"
          title="Show a notification"
          description={NOTIFY_HELP[status]}
          checked={prefs.notify && status === 'granted'}
          disabled={blocked}
          onChange={() => void toggleNotify()}
        />
      </div>
      <figure className={`notices${prefs.notify && status === 'granted' ? '' : ' is-off'}`}>
        <figcaption className="setting-desc">What it says, at the lengths you chose</figcaption>
        {examples(settings).map((m) => (
          <div key={m.title} className="notice-card">
            <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} width="32" height="32" alt="" />
            <p>
              <b>{m.title}</b>
              {m.body}
            </p>
          </div>
        ))}
      </figure>
    </SettingsPanel>
  );
}

/** The notification after the first focus session of a cycle, and after the break that follows it. */
function examples(settings: Settings) {
  const ended = (phase: Phase): SessionRecord => ({ phase, startedAt: 0, endedAt: 1, plannedMs: 1, actualMs: 1, completed: true });
  const then = (phase: Phase, starts: boolean): PomodoroState => {
    const durationMs = phaseDurationMs(phase, settings);
    return { phase, completedInCycle: 1, countdown: starts ? { status: 'running', durationMs, startedAt: 0, endsAt: durationMs } : { status: 'idle', durationMs } };
  };
  return [
    alertMessage(ended('focus'), then('shortBreak', settings.autoStartBreaks), settings),
    alertMessage(ended('shortBreak'), then('focus', settings.autoStartFocus), settings),
  ];
}
