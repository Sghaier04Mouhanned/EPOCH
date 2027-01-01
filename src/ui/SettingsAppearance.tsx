// Settings > Appearance: light or dark, and what surrounds the time while a
// focus session runs. Each choice is a small picture of itself, drawn with
// the same colours and the same parts as the real screens.

import { useSyncExternalStore } from 'react';
import type { Settings } from '../engine/pomodoro';
import { FocusDial, FocusRuler } from './FocusFace';
import { formatCountdown } from './format';
import { focusViewStore, type FocusView } from './prefs';
import { PictureChoice, SettingsPanel, useSavedStamp } from './SettingsParts';
import { subjectStyle } from './subjectStyle';
import { themeStore, type ThemePref } from './theme';

export const THEMES: { value: ThemePref; label: string; note?: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export const FOCUS_VIEWS: { value: FocusView; label: string; note: string }[] = [
  { value: 'level', label: 'Level', note: 'The window starts full and sinks to the floor.' },
  { value: 'dial', label: 'Dial', note: 'A hundred marks around the time go out one by one.' },
  { value: 'ruler', label: 'Ruler', note: 'The minutes left slide under a fixed needle.' },
  { value: 'plain', label: 'Plain', note: 'Only the time.' },
];

export function AppearanceSettings({ settings }: { settings: Settings }) {
  const view = useSyncExternalStore(focusViewStore.subscribe, focusViewStore.get);
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.get);
  const [savedTheme, stampTheme] = useSavedStamp();
  const [savedView, stampView] = useSavedStamp();

  return (
    <>
      <SettingsPanel title="Theme" description="For every screen, on this device only. System follows your device." stamp={savedTheme}>
        <PictureChoice
          label="Theme"
          options={THEMES.map((t) => ({
            ...t,
            picture:
              t.value === 'system' ? (
                <>
                  <MiniScreen theme="light" />
                  <MiniScreen theme="dark" />
                </>
              ) : (
                <MiniScreen theme={t.value} />
              ),
          }))}
          value={theme}
          onChange={(next) => {
            themeStore.set(next);
            stampTheme();
          }}
        />
      </SettingsPanel>
      <SettingsPanel title="While you focus" description="What fills the window as a focus session runs." stamp={savedView}>
        <PictureChoice
          label="While you focus"
          options={FOCUS_VIEWS.map((v) => ({ ...v, picture: <MiniFocus view={v.value} minutes={settings.focusMinutes} /> }))}
          value={view}
          onChange={(next) => {
            focusViewStore.set(next);
            stampView();
          }}
        />
      </SettingsPanel>
    </>
  );
}

/** The Timer screen in miniature, always in one theme. */
function MiniScreen({ theme }: { theme: 'light' | 'dark' }) {
  return (
    <span className={`mini in-${theme}`}>
      <span className="mini-panel mini-time">
        25:00
        <i className="mini-button" />
      </span>
      <span className="mini-panel mini-plan">
        {[3, 0, 1].map((colour) => (
          <i key={colour} style={subjectStyle({ colour })} />
        ))}
      </span>
      <span className="mini-panel mini-strip">
        {[3, 3, 0, 0, 1].map((colour, i) => (
          <i key={i} style={subjectStyle({ colour })} />
        ))}
      </span>
    </span>
  );
}

/** How far along the pictured session is. */
const PICTURED = 0.4;

/** The full-screen view in miniature, part way through a session of the length chosen. */
function MiniFocus({ view, minutes }: { view: FocusView; minutes: number }) {
  const durationMs = minutes * 60_000;
  const leftMs = durationMs * (1 - PICTURED);
  return (
    <span className="mini-focus" data-pictured={view}>
      {view === 'level' && <span className="focus-level" style={{ transform: `translateY(${PICTURED * 100}%)` }} />}
      {view === 'dial' && <FocusDial progress={PICTURED} />}
      <b>{formatCountdown(leftMs)}</b>
      {view === 'ruler' && <FocusRuler leftMs={leftMs} durationMs={durationMs} />}
    </span>
  );
}
