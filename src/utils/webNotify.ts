/** Browser notifications for the 1-on-1 support chat. Alerts only fire while the
 *  signed-in console or banking session is open (no service worker / push). */

export type MessageAlert = {
  id: string;
  title: string;
  body: string;
  tag?: string;
  threadId?: string;
};

const PROMPT_KEY = 'chase-desktop-alerts-dismissed';

export function desktopAlertPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export function desktopAlertPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissDesktopAlertPrompt() {
  try {
    localStorage.setItem(PROMPT_KEY, '1');
  } catch {
    /* ignore */
  }
}

export async function enableDesktopAlerts(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

export function showDesktopNotification(alert: MessageAlert, onClick?: () => void): boolean {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const n = new Notification(alert.title, {
      body: (alert.body || '').slice(0, 140),
      tag: alert.tag || alert.id,
    });
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        /* ignore */
      }
      onClick?.();
      n.close();
    };
    window.setTimeout(() => {
      try {
        n.close();
      } catch {
        /* ignore */
      }
    }, 8000);
    return true;
  } catch {
    return false;
  }
}

/** First snapshot seeds the set and never alerts. Later ids not in the set are new. */
export function takeNewMessageIds(seen: Set<string> | null, ids: string[]): { seen: Set<string>; fresh: string[] } {
  if (seen == null) return { seen: new Set(ids), fresh: [] };
  const fresh = ids.filter((id) => !seen.has(id));
  for (const id of fresh) seen.add(id);
  return { seen, fresh };
}
