// Browser wiring for the timer store: the tick loop, catching up when the tab
// becomes visible again, and keeping several open tabs in sync.

import { ALERT_PREFS_KEY, connectAlerts, createAlertPrefs, type AlertPrefsStore } from '../alerts/browser';
import { ACTIVE_TIMER_KEY } from '../storage/activeTimer';
import { inOneStep, openPlanRepo, openSubjectRepo, type PlanRepo, type SubjectRepo } from '../storage/db';
import { browserStorage, type KeyValueStorage } from '../storage/kv';
import { openSessionRepo, type SessionRepo } from '../storage/sessions';
import { SETTINGS_KEY } from '../storage/settings';
import { pastExams } from '../study/exams';
import { distinctColours } from '../study/subjects';
import { createTimerStore, type TimerStore } from './timerStore';

const TICK_MS = 250;
const CHANNEL = 'epoch';

export interface BrowserApp {
  store: TimerStore;
  sessions: SessionRepo;
  subjects: SubjectRepo;
  plans: PlanRepo;
  /** Run several writes to them as one: all of it is saved, or none of it. */
  inOneStep<T>(work: () => Promise<T>): Promise<T>;
  storage: KeyValueStorage;
  alertPrefs: AlertPrefsStore;
  /** Call `listener` whenever stored data (sessions, subjects, plans) changes in this tab or another. */
  watchHistory(listener: () => void): () => void;
  /** Announce a change made outside the timer (a plan, a subject, an import, a delete) here and in other tabs. */
  historyChanged(): void;
}

export function createBrowserApp(now?: () => number): BrowserApp {
  const sessions = openSessionRepo();
  const storage = browserStorage();
  const store = createTimerStore({ storage, sessions, now });
  const channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(CHANNEL);

  const listeners = new Set<() => void>();
  const historyChanged = () => {
    for (const l of listeners) l();
    // The timer state reaches other tabs through the `storage` event, but a
    // session write lands in IndexedDB a moment later, so announce it once done.
    channel?.postMessage('history');
  };
  store.onSessionWritten(historyChanged);

  return {
    store,
    sessions,
    subjects: openSubjectRepo(),
    plans: openPlanRepo(),
    inOneStep: (work) => inOneStep(work),
    storage,
    alertPrefs: createAlertPrefs(storage),
    historyChanged,
    watchHistory(listener) {
      listeners.add(listener);
      const onMessage = () => listener();
      channel?.addEventListener('message', onMessage);
      return () => {
        listeners.delete(listener);
        channel?.removeEventListener('message', onMessage);
      };
    },
  };
}

/** Start ticking, alerting and listening for tab/visibility changes. Returns a cleanup function. */
export function connectBrowser(app: BrowserApp): () => void {
  const { store } = app;
  const offAlerts = connectAlerts(store, app.alertPrefs, app.storage);
  // Background tabs throttle this interval heavily; that is fine, because the
  // engine derives time from timestamps and the visibility handler catches up.
  const interval = window.setInterval(store.tick, TICK_MS);

  const onVisibility = () => {
    if (document.visibilityState === 'visible') store.tick();
  };
  // `storage` fires only in *other* tabs, so there is no echo back to the writer.
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACTIVE_TIMER_KEY || e.key === SETTINGS_KEY) store.reloadFromStorage();
    if (e.key === ALERT_PREFS_KEY) app.alertPrefs.reload();
  };

  // No two active subjects share a colour: fix any that do, from before the
  // palette grew or from an imported backup. And an exam date clears itself
  // once its day has passed. Every tab reaches the same answer.
  let tidying = false;
  const tidySubjects = async () => {
    if (tidying) return;
    tidying = true;
    try {
      const cleared = pastExams(await app.subjects.all(), Date.now());
      if (cleared.length) await app.subjects.putMany(cleared);
      const changed = distinctColours(await app.subjects.all());
      if (changed.length) await app.subjects.putMany(changed);
      if (cleared.length || changed.length) app.historyChanged();
    } catch {
      // Storage unavailable: subjects stay as they are, and the next change tries again.
    } finally {
      tidying = false;
    }
  };
  void tidySubjects();
  const offTidy = app.watchHistory(() => void tidySubjects());
  // A day passing (the tab left open overnight, or woken in the morning) can end an exam too.
  const onVisible = () => {
    if (document.visibilityState === 'visible') void tidySubjects();
  };
  document.addEventListener('visibilitychange', onVisible);

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('storage', onStorage);
  return () => {
    offTidy();
    document.removeEventListener('visibilitychange', onVisible);
    offAlerts();
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('storage', onStorage);
  };
}
