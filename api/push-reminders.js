// Vercel zamanlanmış görevi (vercel.json → crons): her akşam 17.00 UTC'de (Türkiye saatiyle 20.00) çalışır ve
// o gün günlük hedefini bitirmemiş, bildirimi açık kullanıcılara hatırlatma yollar.
//
// Vercel görevi çağırırken "Authorization: Bearer <CRON_SECRET>" başlığını ekler; başka kimse tetikleyemez.
// Gerekli ortam değişkenleri (yalnızca Vercel'de, tarayıcıya gitmez):
//   CRON_SECRET, VAPID_PRIVATE_KEY, VAPID_SUBJECT (ör. mailto:destek@kelimanya.com.tr),
//   SUPABASE_SERVICE_ROLE_KEY, ayrıca tarayıcıyla ortak VITE_SUPABASE_URL ve VITE_VAPID_PUBLIC_KEY.
import { createClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import { reminderFor } from "../src/lib/reminder.js";

export const config = { maxDuration: 60 };

const PAGE = 1000;
const PARALLEL = 20;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const {
    CRON_SECRET,
    VAPID_PRIVATE_KEY,
    VAPID_SUBJECT,
    VITE_VAPID_PUBLIC_KEY,
    VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
  } = process.env;
  if (!CRON_SECRET || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT || !VITE_VAPID_PUBLIC_KEY || !VITE_SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(503).json({ error: "not_configured" });
  }
  if (req.headers.authorization !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: "unauthorized" });

  setVapidDetails(VAPID_SUBJECT, VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const db = createClient(VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const now = Date.now();
  const stats = { checked: 0, sent: 0, removed: 0, failed: 0 };

  try {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from("push_subscriptions")
        .select("endpoint, p256dh, auth, tz, streak, done_day, seen_day, last_sent")
        .order("endpoint")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    stats.checked = rows.length;

    const due = rows.map((row) => ({ row, msg: reminderFor(row, now) })).filter((x) => x.msg);
    for (let i = 0; i < due.length; i += PARALLEL) {
      await Promise.all(due.slice(i, i + PARALLEL).map(({ row, msg }) => send(db, row, msg, stats)));
    }
    return res.status(200).json(stats);
  } catch (err) {
    console.error("push-reminders", err?.message || err);
    return res.status(500).json({ error: "failed", ...stats });
  }
}

async function send(db, row, msg, stats) {
  const subscription = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } };
  const payload = JSON.stringify({ title: msg.title, body: msg.body, url: "/" });
  try {
    await sendNotification(subscription, payload, { TTL: 4 * 60 * 60, urgency: "normal" });
    await db.from("push_subscriptions").update({ last_sent: msg.today }).eq("endpoint", row.endpoint);
    stats.sent += 1;
  } catch (err) {
    // 404/410: kullanıcı bildirimi kapatmış ya da uygulamayı silmiş; abonelik artık geçersiz.
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      await db.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
      stats.removed += 1;
    } else {
      stats.failed += 1;
    }
  }
}
