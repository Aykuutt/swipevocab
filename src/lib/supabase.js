// Supabase bağlantısı. Değerler .env.local (yerelde) ve Vercel ortam değişkenlerinden gelir.
// Publishable (anon) anahtar tarayıcıda görünmek üzere tasarlanmıştır; veriyi koruyan,
// supabase/schema.sql içindeki satır düzeyi güvenlik kurallarıdır.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && key);

// Şifre sıfırlama bağlantısı (#...type=recovery). Supabase istemcisi URL'yi okuyup temizler ve
// PASSWORD_RECOVERY olayını React dinleyicisi kurulmadan önce yayabilir; bu yüzden burada yakalanır.
function urlIsRecovery() {
  if (typeof window === "undefined") return false;
  const { hash, search } = window.location;
  return /(^|[#&?])type=recovery(&|$)/.test(hash) || /(^|[?&])type=recovery(&|$)/.test(search);
}
let recoveryPending = urlIsRecovery();

/** Şifre sıfırlama bağlantısıyla gelindi mi (yeni şifre kaydedilene kadar true). */
export const isRecoveryPending = () => recoveryPending;
export const clearRecoveryFlag = () => {
  recoveryPending = false;
};

export const supabase = isSupabaseConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true, // e-posta onayı ve şifre sıfırlama bağlantıları
      },
    })
  : null;

supabase?.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") recoveryPending = true;
});
