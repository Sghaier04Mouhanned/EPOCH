// Settings: an index of its parts, each with its value now, beside the part
// that is open. Every part has an address of its own and fits one screen; on
// a small screen the index becomes a row of tabs.

import { useLayoutEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { notifyStatus } from '../alerts/browser';
import type { BrowserApp } from '../app/browser';
import type { TimerSnapshot } from '../app/timerStore';
import { latest, useStored } from '../app/useStored';
import { activeSubjects } from '../study/subjects';
import { plural } from './format';
import { focusViewStore } from './prefs';
import { AREAS, areaHref, type Area } from './route';
import { AlertSettings } from './SettingsAlerts';
import { AppearanceSettings, FOCUS_VIEWS, THEMES } from './SettingsAppearance';
import { DataSettings } from './SettingsData';
import { SubjectSettings } from './SettingsSubjects';
import { TimerSettings } from './SettingsTimer';
import { subjectStyle } from './subjectStyle';
import { themeStore } from './theme';
import { useWidth } from './useWidth';

const AREA_LABEL: Record<Area, string> = {
  timer: 'Timer',
  subjects: 'Subjects',
  alerts: 'Alerts',
  appearance: 'Appearance',
  data: 'Data',
};

export function SettingsScreen({ app, snapshot, area }: { app: BrowserApp; snapshot: TimerSnapshot; area: Area }) {
  const { settings } = snapshot;
  const stored = useStored(app);
  const data = latest(stored);
  const alerts = useSyncExternalStore(app.alertPrefs.subscribe, app.alertPrefs.get);
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.get);
  const view = useSyncExternalStore(focusViewStore.subscribe, focusViewStore.get);
  const subjects = activeSubjects(data?.subjects ?? []);
  const unread = stored.status === 'error' && "Couldn't be read";
  const label = <T,>(options: readonly { value: T; label: string }[], value: T) => options.find((o) => o.value === value)?.label ?? '';

  const values: Record<Area, ReactNode> = {
    timer: `${settings.focusMinutes} / ${settings.shortBreakMinutes} / ${settings.longBreakMinutes} min`,
    subjects: subjects.length ? (
      <>
        <span className="sr-only">{subjects.length}</span>
        <span className="index-dots" aria-hidden="true">
          {subjects.map((s) => (
            <i key={s.id} className="dot dot-subject" style={subjectStyle(s)} />
          ))}
        </span>
      </>
    ) : (
      data ? 'None yet' : unread
    ),
    alerts: [alerts.sound && 'Sound', alerts.notify && notifyStatus() === 'granted' && 'Notification'].filter(Boolean).join(', ') || 'Off',
    appearance: `${label(THEMES, theme)}, ${label(FOCUS_VIEWS, view)}`,
    data: data ? (data.sessions.length ? plural(data.sessions.length, 'session') : 'Nothing recorded yet') : unread,
  };

  return (
    <>
      <header className="title-row">
        <h1>Settings</h1>
        <p className="subline">Changes save as you make them.</p>
      </header>
      <div className="settings">
        <Index area={area} values={values} />
        <div key={area} className="settings-area">
          {area === 'timer' && <TimerSettings app={app} snapshot={snapshot} />}
          {area === 'subjects' && <SubjectSettings app={app} stored={stored} />}
          {area === 'alerts' && <AlertSettings app={app} settings={settings} />}
          {area === 'appearance' && <AppearanceSettings settings={settings} />}
          {area === 'data' && <DataSettings app={app} settings={settings} stored={stored} />}
        </div>
      </div>
    </>
  );
}

/** The parts of Settings, the open one on a raised ground that slides to the next. */
function Index({ area, values }: { area: Area; values: Record<Area, ReactNode> }) {
  const [nav, width] = useWidth<HTMLElement>();
  const [at, setAt] = useState<CSSProperties>();
  useLayoutEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!link) return;
    setAt({ transform: `translate(${link.offsetLeft}px, ${link.offsetTop}px)`, width: link.offsetWidth, height: link.offsetHeight });
    // Where the tabs are wider than the screen, the open one comes into view.
    const over = nav.current!.scrollWidth > nav.current!.clientWidth;
    if (over) nav.current!.scrollTo({ left: link.offsetLeft - (nav.current!.clientWidth - link.offsetWidth) / 2 });
  }, [area, width, nav]);

  return (
    <nav ref={nav} className="settings-index" aria-label="Settings">
      {at && <span className="index-highlight" style={at} aria-hidden="true" />}
      {AREAS.map((a) => (
        <a key={a} href={areaHref(a)} aria-current={a === area ? 'page' : undefined}>
          <span className="index-name">{AREA_LABEL[a]}</span>
          <span className="index-value num">{values[a] || '\u00a0'}</span>
        </a>
      ))}
    </nav>
  );
}
