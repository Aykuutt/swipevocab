import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { buildWordPages } from "./scripts/wordPages.mjs";

// Google AdSense: VITE_ADSENSE_CLIENT (ca-pub-...) yazılıysa site doğrulama etiketi ve /ads.txt eklenir.
// Reklam betiği uygulamanın her ekranına KONMAZ (AdSense içeriksiz ekranlarda reklamı yasaklar): uygulamada
// yalnızca AdSlot gerektiğinde yükler, ayrıca /kelimeler/ altındaki içerik sayfalarında bulunur.
// Kelime sayfaları ve site haritası da burada üretilir (bkz. scripts/wordPages.mjs).
function adsense(client, slot) {
  const valid = /^ca-pub-\d{10,20}$/.test(client || "");
  return {
    name: "kelimanya-adsense",
    transformIndexHtml() {
      if (!valid) return [];
      return [{ tag: "meta", attrs: { name: "google-adsense-account", content: client }, injectTo: "head" }];
    },
    generateBundle() {
      if (valid) {
        const pub = client.replace(/^ca-/, "");
        this.emitFile({ type: "asset", fileName: "ads.txt", source: `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n` });
      }
      const { files, urls } = buildWordPages({ client: valid ? client : "", slot: valid ? slot || "" : "" });
      for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: "asset", fileName, source });
      const all = ["/", "/hakkinda.html", "/iletisim.html", "/gizlilik.html", "/hesap-silme.html", ...urls];
      const day = new Date().toISOString().slice(0, 10);
      const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all
        .map((u) => `  <url><loc>https://kelimanya.com.tr${u}</loc><lastmod>${day}</lastmod></url>`)
        .join("\n")}\n</urlset>\n`;
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    adsense(loadEnv(mode, process.cwd(), "VITE_").VITE_ADSENSE_CLIENT, loadEnv(mode, process.cwd(), "VITE_").VITE_ADSENSE_SLOT_LESSON_END),
    // PWA: telefona uygulama gibi kurulur, internetsizken de açılır.
    VitePWA({
      registerType: "autoUpdate", // yeni sürüm yayınlanınca kendiliğinden güncellenir
      injectRegister: false, // kayıt src/lib/pwa.js içinde: yeni sürüm gelince sayfa yenilenir
      includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
      manifest: {
        name: "Kelimanya",
        short_name: "Kelimanya",
        description: "Kelimeleri kaydır, öğren: İngilizce, Almanca, İspanyolca ve Fransızca kelime pratiği.",
        id: "/",
        lang: "tr",
        categories: ["education", "games"],
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#150F1F",
        theme_color: "#150F1F",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Uygulama kabuğu önbelleğe alınır; canlı konuşma parçası (yalnızca çevrimiçi) hariç.
        // Yazı tiplerinden yalnızca Türkçe için gereken Latin dosyaları; diğer alfabeler gerekirse inerken önbelleğe alınır.
        globPatterns: ["**/*.{js,css,html,svg,png}", "**/*-latin-*.woff2"],
        globIgnores: ["**/Talk-*.js", "audio/**", "kelimeler/**"],
        // Yeni sürüm iner inmez devreye girsin. injectRegister kapalı olduğu için eklenti bunu kendisi açmıyor;
        // açık olmazsa yeni sürüm, uygulama tamamen kapatılana kadar "bekliyor" durumunda kalıyor.
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ["push-sw.js"], // günlük hatırlatma bildirimleri (public/push-sw.js)
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/\.well-known\//, /^\/api\//, /^\/(gizlilik|hesap-silme|hakkinda|iletisim|kelimeler)/, /^\/(ads|robots)\.txt$/, /^\/sitemap\.xml$/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith(".woff2"),
            handler: "CacheFirst",
            options: { cacheName: "fonts", expiration: { maxEntries: 30 } },
          },
          {
            // Kelime ses kayıtları: bir kez indirilince internetsiz de çalar.
            urlPattern: ({ url }) => url.pathname.startsWith("/audio/"),
            handler: "CacheFirst",
            options: {
              cacheName: "audio",
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
      },
    }),
  ],
  build: {
    // Canlı konuşma parçası (LiveKit) ~600 KB; yalnızca o ekran açılınca indirilir.
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Kütüphaneler ayrı dosyalarda: uygulama kodu değişince tarayıcı bunları yeniden indirmez.
        manualChunks: {
          react: ["react", "react-dom"],
          supabase: ["@supabase/supabase-js"],
        },
      },
    },
  },
}));
