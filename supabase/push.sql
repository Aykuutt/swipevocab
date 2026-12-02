-- Kelimanya: günlük hatırlatma bildirimleri (Web Push).
-- Supabase SQL Editor'da bir kez çalıştır. Tekrar çalıştırmak güvenlidir. Mevcut verilere dokunmaz.
--
-- Her satır bir cihazın bildirim aboneliği. Kullanıcı yalnızca kendi satırlarını görür ve yazar.
-- Akşam çalışan sunucu görevi (api/push-reminders.js) bu tabloyu service_role anahtarıyla okur;
-- o anahtar yalnızca Vercel'de durur, tarayıcıya hiç gitmez.

create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  tz         text not null default 'Europe/Istanbul',
  streak     int  not null default 0,
  done_day   date,          -- günlük hedefin en son tamamlandığı gün (kullanıcının yerel takvimi)
  seen_day   date,          -- uygulamanın en son açıldığı gün
  last_sent  date,          -- en son hatırlatma gönderilen gün
  created_at timestamptz not null default now(),
  constraint push_endpoint_len check (char_length(endpoint) <= 1000 and endpoint like 'https://%'),
  constraint push_keys_len check (char_length(p256dh) <= 200 and char_length(auth) <= 100),
  constraint push_tz_len check (char_length(tz) <= 64),
  constraint push_streak_range check (streak between 0 and 100000)
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists push_select_own on public.push_subscriptions;
create policy push_select_own
  on public.push_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists push_insert_own on public.push_subscriptions;
create policy push_insert_own
  on public.push_subscriptions for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists push_update_own on public.push_subscriptions;
create policy push_update_own
  on public.push_subscriptions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists push_delete_own on public.push_subscriptions;
create policy push_delete_own
  on public.push_subscriptions for delete to authenticated
  using ((select auth.uid()) = user_id);
