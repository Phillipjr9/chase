import React, { useState } from 'react';
import { Bell } from 'lucide-react';
import {
  desktopAlertPermission,
  desktopAlertPromptDismissed,
  dismissDesktopAlertPrompt,
  enableDesktopAlerts,
} from '../utils/webNotify';

/** One-click permission for OS notifications. Hidden once granted, denied, or dismissed. */
export const DesktopAlertsBanner: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const [perm, setPerm] = useState(desktopAlertPermission);
  const [hidden, setHidden] = useState(desktopAlertPromptDismissed);

  if (hidden || perm !== 'default') return null;

  return (
    <div
      className={
        compact
          ? 'mx-4 mb-3 flex items-center justify-between gap-2 rounded-lg bg-white/15 px-3 py-1.5 text-[11px] text-white'
          : 'flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CFE0F0] bg-[#EAF2FA] px-3 py-2 text-[12px] text-[#003a70]'
      }
    >
      <span className="inline-flex items-center gap-1.5">
        <Bell className="h-3.5 w-3.5 shrink-0" />
        Get a desktop alert when a new message arrives while this page is open.
      </span>
      <span className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          className="font-semibold underline cursor-pointer"
          onClick={() => {
            void enableDesktopAlerts().then((ok) => setPerm(ok ? 'granted' : desktopAlertPermission()));
          }}
        >
          Turn on
        </button>
        <button
          type="button"
          className="cursor-pointer opacity-70 hover:opacity-100"
          onClick={() => {
            dismissDesktopAlertPrompt();
            setHidden(true);
          }}
        >
          Not now
        </button>
      </span>
    </div>
  );
};
