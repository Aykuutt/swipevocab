// LiveKit odasına yalnızca sesle bağlanır ve odanın durumunu izler.
import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectionErrorReason, DisconnectReason, LogLevel, Room, RoomEvent, Track, setLogExtension } from "livekit-client";

const CONNECT_TRIES = 3;
/** Bağlantı tamamen kopunca yeni anahtarla odaya en fazla bu kadar kez yeniden girilir. */
const MAX_REJOINS = 4;

// LiveKit'in kendi uyarı ve hatalarından son birkaçı: hata ekranında "Hata kodu" olarak gösterilir, böylece
// kullanıcının telefonunda ne olduğunu görebiliriz.
const recentLogs = [];
let logHooked = false;
function hookLogs() {
  if (logHooked) return;
  logHooked = true;
  setLogExtension((level, msg, ctx) => {
    if (level < LogLevel.warn) return;
    const err = ctx?.error;
    const extra = err ? ` [${err.status ?? ""} ${err.message ?? err}]` : "";
    recentLogs.push(`${msg}${extra}`.slice(0, 160));
    if (recentLogs.length > 4) recentLogs.shift();
  });
}
const lastLog = () => (recentLogs.length ? ` | ${recentLogs[recentLogs.length - 1]}` : "");

/** ConnectionError'ı okunur kısa koda çevirir: "NotAllowed 403: ...". */
function describeError(err) {
  const reason = typeof err?.reason === "number" ? ConnectionErrorReason[err.reason] : err?.name || "";
  return `${reason}${err?.status ? ` ${err.status}` : ""}${err?.message ? `: ${err.message}` : ""}`;
}

/** İlk bağlantıyı birkaç kez dener (mobil veride ilk el sıkışma bazen zaman aşımına uğrar). */
async function connectWithRetry(room, url, token, isCancelled) {
  let lastErr;
  for (let i = 0; i < CONNECT_TRIES; i++) {
    if (isCancelled()) return;
    try {
      await room.connect(url, token, { maxRetries: 2, peerConnectionTimeout: 20_000 });
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr;
}

/**
 * status: connecting | connected | reconnecting | ended | error
 * error: "mic_denied" | "connect_failed" | "connection_lost"
 *
 * Zayıf mobil bağlantılar için: ilk bağlantı birkaç kez denenir, kısa kopmalarda LiveKit kendisi yeniden bağlanır
 * (bu sırada status "reconnecting" olur), ses kopuk paketlere karşı yedekli (RED) ve sessizlikte az veriyle (DTX) gönderilir.
 * LiveKit kendi yeniden bağlanmasında eski anahtarı kullanır; mobil veride IP değişince sunucu bunu reddedebilir
 * (kopma sebebi 12, USER_REJECTED). O durumda `refresh` ile yeni anahtar alınıp odaya baştan girilir.
 */
export function useVoiceRoom({ url, token, refresh }) {
  const [creds, setCreds] = useState({ url, token }); // bir görüşme boyunca ilk anahtar sabit
  const rejoins = useRef(0);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const [status, setStatus] = useState("connecting");
  const [error, setError] = useState(null);
  const [errorDetail, setErrorDetail] = useState("");
  const [partnerHere, setPartnerHere] = useState(false);
  const [partnerLeft, setPartnerLeft] = useState(false);
  const [speaking, setSpeaking] = useState({ me: false, partner: false });
  const [muted, setMuted] = useState(false);
  const [needsAudioStart, setNeedsAudioStart] = useState(false);
  const roomRef = useRef(null);
  const leftOnPurpose = useRef(false);
  const mutedRef = useRef(false);
  hookLogs();

  useEffect(() => {
    const { url, token } = creds;
    if (!url || !token) return;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      disconnectOnPageLeave: true,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      publishDefaults: { dtx: true, red: true },
    });
    roomRef.current = room;
    const audioEls = new Set();
    let cancelled = false;
    let joined = false; // ilk bağlantı kurulana kadarki kopmaları connectWithRetry ele alır
    leftOnPurpose.current = false;

    const syncPartner = () => setPartnerHere(room.remoteParticipants.size > 0);

    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio) return;
        const el = track.attach();
        el.style.display = "none";
        document.body.appendChild(el);
        audioEls.add(el);
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => {
          el.remove();
          audioEls.delete(el);
        });
      })
      .on(RoomEvent.ParticipantConnected, () => {
        syncPartner();
        setPartnerLeft(false);
      })
      .on(RoomEvent.ParticipantDisconnected, () => {
        syncPartner();
        if (room.remoteParticipants.size === 0) setPartnerLeft(true);
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        const me = room.localParticipant.identity;
        setSpeaking({
          me: speakers.some((p) => p.identity === me),
          partner: speakers.some((p) => p.identity !== me),
        });
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudioStart(!room.canPlaybackAudio))
      .on(RoomEvent.Reconnecting, () => {
        if (!cancelled) setStatus("reconnecting");
      })
      .on(RoomEvent.Reconnected, () => {
        if (!cancelled) {
          syncPartner();
          setStatus("connected");
        }
      })
      .on(RoomEvent.Disconnected, (reason) => {
        if (cancelled || leftOnPurpose.current || !joined) return;
        // Kullanıcı kendisi çıkmadıysa ve yeniden bağlanma da başaramadıysa bağlantı kopmuştur.
        if (reason === DisconnectReason.CLIENT_INITIATED) {
          setStatus("ended");
          return;
        }
        const lost = () => {
          setErrorDetail(`disconnect ${reason ?? ""}${lastLog()}`);
          setError("connection_lost");
          setStatus("error");
        };
        // Aynı hesap başka yerden girdiyse ya da oda kapandıysa tekrar denemek anlamsız.
        const final = [DisconnectReason.DUPLICATE_IDENTITY, DisconnectReason.ROOM_DELETED, DisconnectReason.PARTICIPANT_REMOVED].includes(reason);
        if (final || !refreshRef.current || rejoins.current >= MAX_REJOINS) return lost();
        rejoins.current += 1;
        setStatus("reconnecting");
        refreshRef.current()
          .then((next) => {
            if (!cancelled) setCreds({ url: next.url, token: next.token });
          })
          .catch(() => {
            if (!cancelled) lost();
          });
      });

    (async () => {
      try {
        await connectWithRetry(room, url, token, () => cancelled);
        if (cancelled) return;
        joined = true;
        syncPartner();
        try {
          await room.localParticipant.setMicrophoneEnabled(!mutedRef.current);
        } catch {
          if (!cancelled) {
            setError("mic_denied");
            setStatus("error");
          }
          return;
        }
        setNeedsAudioStart(!room.canPlaybackAudio);
        setStatus("connected");
      } catch (err) {
        if (!cancelled) {
          setErrorDetail(`${describeError(err)}${lastLog()}`);
          setError("connect_failed");
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      room.disconnect();
      audioEls.forEach((el) => el.remove());
      roomRef.current = null;
    };
  }, [creds]);

  const toggleMute = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    await room.localParticipant.setMicrophoneEnabled(!next);
    mutedRef.current = next;
    setMuted(next);
  }, [muted]);

  const startAudio = useCallback(async () => {
    await roomRef.current?.startAudio();
    setNeedsAudioStart(false);
  }, []);

  const leave = useCallback(() => {
    leftOnPurpose.current = true;
    roomRef.current?.disconnect();
  }, []);

  return { status, error, errorDetail, partnerHere, partnerLeft, speaking, muted, toggleMute, needsAudioStart, startAudio, leave };
}
