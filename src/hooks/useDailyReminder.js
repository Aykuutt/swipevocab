// Ayarlar'daki "Günlük hatırlatma" düğmesinin durumu: destek var mı, açık mı, açıp kapatma.
import { useCallback, useEffect, useState } from "react";
import { currentSubscription, disableReminders, enableReminders, pushSupport } from "../lib/push";
import { useApp } from "../state/AppContext";

export function useDailyReminder() {
  const { state } = useApp();
  const [support, setSupport] = useState(pushSupport);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    currentSubscription()
      .then((sub) => alive && setOn(!!sub))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const toggle = useCallback(
    async (next) => {
      if (busy || !state.user || state.user.guest) return;
      setBusy(true);
      setError(null);
      try {
        if (next) setOn(await enableReminders(state.user.id, state));
        else {
          await disableReminders();
          setOn(false);
        }
      } catch {
        setError("Bildirim ayarlanamadı. İnternet bağlantını kontrol edip tekrar dene.");
      } finally {
        setSupport(pushSupport());
        setBusy(false);
      }
    },
    [busy, state],
  );

  return { support, on, busy, error, toggle };
}
