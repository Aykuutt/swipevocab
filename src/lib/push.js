// Günlük hatırlatma bildirimi aboneliği (Web Push).
// Tarayıcı bir abonelik (endpoint + anahtarlar) üretir; biz bunu Supabase'deki push_subscriptions tablosuna
// yazarız. Akşam sunucu görevi (api/push-reminders.js) o gün çalışmayanlara bildirim yollar.
// Yalnızca VAPID genel anahtarı tarayıcıda durur; özel anahtar yalnızca Vercel'de.
import { reminderFields, validTimeZone } from "./reminder";
import { storage } from "./storage";
import { supabase } from "./supabase";
import { STORAGE_PREFIX } from "../config";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;
const SYNC_KEY = `${STORAGE_PREFIX}:push-sync`;

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

/** unavailable (sunucu ayarlı değil) | unsupported | ios-install (önce ana ekrana eklenmeli) | denied | ok */
export function pushSupport() {
  if (typeof window === "undefined" || !VAPID_PUBLIC_KEY || !supabase) return "unavailable";
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!capable) return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "ok";
}

function base64UrlToBytes(value) {
  const padded = (value + "=".repeat((4 - (value.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function registration() {
  return navigator.serviceWorker.ready;
}

export async function currentSubscription() {
  if (pushSupport() !== "ok") return null;
  const reg = await registration();
  return reg.pushManager.getSubscription();
}

function timeZone() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return validTimeZone(tz) ? tz : "Europe/Istanbul";
}

async function saveRow(userId, sub, state) {
  const json = sub.toJSON();
  const fields = reminderFields(state, Date.now());
  const { error } = await supabase.from("push_subscriptions").upsert({
    endpoint: json.endpoint,
    user_id: userId,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    tz: timeZone(),
    ...fields,
  });
  if (error) throw error;
  storage.set(SYNC_KEY, { endpoint: json.endpoint, userId, ...fields });
}

/** İzin ister, aboneliği oluşturur ve kaydeder. */
export async function enableReminders(userId, state) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return false;
  const reg = await registration();
  const subscribe = () =>
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY) });
  const existing = await reg.pushManager.getSubscription();
  try {
    await saveRow(userId, existing || (await subscribe()), state);
  } catch (err) {
    // Bu cihazın eski aboneliği başka bir hesaba ait olabilir: yenisini açıp onu kaydet.
    if (!existing) throw err;
    await existing.unsubscribe().catch(() => {});
    await saveRow(userId, await subscribe(), state);
  }
  return true;
}

export async function disableReminders() {
  const sub = await currentSubscription();
  storage.remove(SYNC_KEY);
  if (!sub) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe().catch(() => {});
}

/**
 * Abonelik varsa seri ve son çalışılan günü günceller; değişiklik yoksa hiç yazmaz.
 * Böylece sunucu "bugün çalıştı mı" sorusuna doğru cevap verir.
 */
export async function syncReminder(userId, state) {
  const sub = await currentSubscription();
  if (!sub) return;
  const prev = storage.get(SYNC_KEY);
  if (prev && prev.userId !== userId) {
    // Aynı cihazda başka hesaba geçildi: önceki hesabın hatırlatmaları bu cihaza gelmesin.
    storage.remove(SYNC_KEY);
    await sub.unsubscribe().catch(() => {});
    return;
  }
  const fields = reminderFields(state, Date.now());
  const same =
    prev &&
    prev.endpoint === sub.endpoint &&
    prev.userId === userId &&
    prev.streak === fields.streak &&
    prev.done_day === fields.done_day &&
    prev.seen_day === fields.seen_day;
  if (!same) await saveRow(userId, sub, state);
}
