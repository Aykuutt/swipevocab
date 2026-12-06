// Google AdSense reklam alanı. Yayıncı ya da birim kimliği ayarlı değilse (bkz. config.js ADS) hiçbir şey çizmez.
// AdSense, içeriği olmayan ekranlarda (açılış, giriş, bitiş/tebrik ekranları) reklamı yasaklar; bu yüzden yalnızca
// içerikli ekranlarda (ör. dolu kelime defteri) kullanılır ve reklam betiği de ancak bu alan çizildiğinde yüklenir.
// Kişiselleştirme onayı AdSense'in kendi onay penceresiyle sorulur (AdSense > Gizlilik ve mesajlaşma).
import { useEffect, useRef } from "react";
import { ADS, FEATURES, isAndroidApp } from "../config";
import { useApp } from "../state/AppContext";

const SCRIPT_ID = "adsbygoogle-js";

/** Reklam betiğini sayfaya bir kez ekler. */
function loadAdScript(client) {
  if (document.getElementById(SCRIPT_ID)) return;
  const s = document.createElement("script");
  s.id = SCRIPT_ID;
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
  document.head.appendChild(s);
}

export default function AdSlot({ slot, className = "" }) {
  const { state } = useApp();
  const pushed = useRef(false);
  const id = ADS.slots[slot];
  const hidden = !ADS.client || !id || (FEATURES.pro && state.isPro) || isAndroidApp();

  useEffect(() => {
    if (hidden || pushed.current) return;
    pushed.current = true;
    try {
      loadAdScript(ADS.client);
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // reklam engelleyici ya da bağlantı yoksa alan boş kalır
    }
  }, [hidden]);

  if (hidden) return null;
  return (
    <div className={`ad-slot ${className}`}>
      <span className="ad-label">Reklam</span>
      <ins
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={ADS.client}
        data-ad-slot={id}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
