// Günlük hatırlatma bildiriminin kuralları. Hem tarayıcı (abonelik bilgisi) hem de akşam çalışan sunucu
// görevi (api/push-reminders.js) bunu kullanır; bu yüzden tarayıcıya ya da Node'a özgü bir şey içermez.

export const DEFAULT_TZ = "Europe/Istanbul";
/** Bu kadar gündür açılmayan uygulamaya hatırlatma gitmez (kimseyi rahatsız etmeyelim). */
export const QUIET_AFTER_DAYS = 14;

const DAY_MS = 86_400_000;

const pad = (n) => String(n).padStart(2, "0");

const keyToMs = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Tarayıcının yerel takvimine göre "YYYY-AA-GG". */
export function localDateKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-AA-GG" tarihine gün ekler (eksi de olur). */
export function addDays(key, n) {
  const t = new Date(keyToMs(key) + n * DAY_MS);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** İki tarih arasındaki gün farkı (b - a). */
export const daysBetween = (a, b) => Math.round((keyToMs(b) - keyToMs(a)) / DAY_MS);

export function validTimeZone(tz) {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Verilen saat dilimindeki takvime göre "YYYY-AA-GG" (geçersiz dilimde İstanbul). */
export function dateInZone(ms, tz) {
  const timeZone = validTimeZone(tz) ? tz : DEFAULT_TZ;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    new Date(ms),
  );
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Uygulama durumundan aboneliğe yazılacak alanlar: günlük hedef en son hangi tarihte bitti, seri kaç.
 * `state.day` uygulamanın gün sayacıdır; bugünün takvim tarihinden geriye sayarak gerçek tarihe çevrilir.
 */
export function reminderFields(state, now) {
  const today = localDateKey(now);
  const done = state.lastCompletedDay > 0 ? addDays(today, state.lastCompletedDay - state.day) : null;
  return { streak: Math.max(0, state.streak | 0), done_day: done, seen_day: today };
}

/**
 * Bu abonelik için bugün hatırlatma gerekiyor mu; gerekiyorsa başlığı ve metni.
 * row: push_subscriptions satırı (tz, streak, done_day, seen_day, last_sent).
 */
export function reminderFor(row, now) {
  const today = dateInZone(now, row.tz);
  if (row.last_sent === today) return null; // bugün zaten gönderildi
  if (row.done_day === today) return null; // bugünkü hedef bitti
  if (row.seen_day && daysBetween(row.seen_day, today) > QUIET_AFTER_DAYS) return null;

  if (row.done_day === addDays(today, -1) && row.streak > 0) {
    return {
      title: "Serin bozulmak üzere! 🔥",
      body: `${row.streak} günlük serini kaybetme. Bugünün kartları seni bekliyor.`,
      today,
    };
  }
  return {
    title: "Bugünün kartları seni bekliyor 📚",
    body: "Birkaç dakikanı ayır, yeni kelimeler öğren ve serini başlat.",
    today,
  };
}
