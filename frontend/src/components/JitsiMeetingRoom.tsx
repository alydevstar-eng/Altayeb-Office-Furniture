"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_URL } from "@/lib/api";

interface JitsiApiInstance {
  dispose: () => void;
  executeCommand: (command: string, ...args: unknown[]) => void;
  addListener: (event: string, cb: (payload: Record<string, unknown>) => void) => void;
}

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (
      domain: string,
      options: Record<string, unknown>,
    ) => JitsiApiInstance;
  }
}

export interface JoinSessionInfo {
  meetingId: number;
  roomId: string;
  jitsiServerUrl: string;
  jwt: string | null;
  isModerator: boolean;
  allowRecording: boolean;
  displayName: string;
  email: string | null;
}

interface MeetingNote {
  id: number;
  authorName: string | null;
  title: string;
  content: string;
  createdAt: string;
}

interface JitsiMeetingRoomProps {
  session: JoinSessionInfo;
  meetingTitle: string;
  token: string;
  onLeave: () => void;
  onEnded: () => void;
}

export function JitsiMeetingRoom({
  session,
  meetingTitle,
  token,
  onLeave,
  onEnded,
}: JitsiMeetingRoomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<JitsiApiInstance | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingId, setRecordingId] = useState<number | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [notes, setNotes] = useState<MeetingNote[]>([]);
  const [noteContent, setNoteContent] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const logEvent = useCallback(
    async (eventType: string, metadata?: Record<string, unknown>) => {
      try {
        await fetch(`${API_URL}/api/meetings/${session.meetingId}/events`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ eventType, metadata }),
        });
      } catch {
        // non-blocking telemetry
      }
    },
    [session.meetingId, token],
  );

  const fetchNotes = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/meetings/${session.meetingId}/notes`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setNotes(await res.json());
      }
    } catch {
      // ignore
    }
  }, [session.meetingId, token]);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  useEffect(() => {
    let cancelled = false;
    let serverUrl = session.jitsiServerUrl.replace(/\/+$/, "");
    if (serverUrl === "http://localhost:8440") {
      serverUrl = "https://localhost:8443";
    }
    if (
      typeof window !== "undefined" &&
      (serverUrl.includes("localhost") || serverUrl.includes("127.0.0.1")) &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      serverUrl = `https://${window.location.hostname}:8443`;
    }
    let domain = "localhost:8443";
    try {
      const parsed = new URL(serverUrl);
      domain = parsed.host;
    } catch {
      domain = serverUrl.replace(/^https?:\/\//, "");
    }

    const initJitsi = () => {
      if (cancelled || !containerRef.current || !window.JitsiMeetExternalAPI) {
        return;
      }
      if (apiRef.current) {
        apiRef.current.dispose();
        apiRef.current = null;
      }

      const api = new window.JitsiMeetExternalAPI(domain, {
        roomName: session.roomId,
        parentNode: containerRef.current,
        width: "100%",
        height: 580,
        jwt: session.jwt || undefined,
        userInfo: {
          displayName: session.displayName,
          email: session.email || undefined,
        },
        configOverwrite: {
          prejoinPageEnabled: false,
          startWithAudioMuted: false,
          startWithVideoMuted: false,
          disableDeepLinking: true,
          defaultLanguage: "ar",
        },
        interfaceConfigOverwrite: {
          SHOW_JITSI_WATERMARK: false,
          SHOW_WATERMARK_FOR_GUESTS: false,
          TOOLBAR_BUTTONS: [
            "microphone",
            "camera",
            "desktop",
            "chat",
            "raisehand",
            "participants-pane",
            "tileview",
            "fullscreen",
            ...(session.isModerator ? ["mute-everyone", "recording"] : []),
            "hangup",
          ],
        },
      });

      apiRef.current = api;

      // Ensure iframe has full camera/mic/screen-share permissions
      const iframe = containerRef.current?.querySelector("iframe");
      if (iframe) {
        iframe.setAttribute(
          "allow",
          "camera *; microphone *; display-capture *; autoplay *; clipboard-write *; fullscreen *",
        );
      }

      api.addListener("videoConferenceJoined", () => {
        logEvent("jitsi_conference_joined");
      });
      api.addListener("videoConferenceLeft", () => {
        onLeave();
      });
      api.addListener("audioMuteStatusChanged", (e) => {
        logEvent("mic_toggled", e);
      });
      api.addListener("videoMuteStatusChanged", (e) => {
        logEvent("camera_toggled", e);
      });
      api.addListener("screenSharingStatusChanged", (e) => {
        logEvent(e.on ? "screen_share_started" : "screen_share_stopped", e);
      });
      api.addListener("raiseHandUpdated", (e) => {
        logEvent("raise_hand", e);
      });
      api.addListener("recordingStatusChanged", (e) => {
        setIsRecording(Boolean(e.on));
      });
    };

    if (window.JitsiMeetExternalAPI) {
      initJitsi();
    } else {
      const script = document.createElement("script");
      script.src = `${serverUrl}/external_api.js`;
      script.async = true;
      script.onload = () => initJitsi();
      script.onerror = () => {
        if (!cancelled) {
          setLoadError(
            `تعذر الاتصال بخادم Jitsi على ${serverUrl}. تأكد من تشغيل حاوية Docker الخاصة بـ Jitsi أو تحديث رابط الخادم من الإعدادات.`,
          );
        }
      };
      document.body.appendChild(script);
    }

    return () => {
      cancelled = true;
      if (apiRef.current) {
        apiRef.current.dispose();
        apiRef.current = null;
      }
    };
  }, [session, logEvent, onLeave]);

  const handleToggleRecording = async () => {
    if (!session.isModerator || !session.allowRecording) return;
    if (!isRecording) {
      const res = await fetch(
        `${API_URL}/api/meetings/${session.meetingId}/recordings/start`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        const data = await res.json();
        setRecordingId(data.recordingId);
        setIsRecording(true);
        apiRef.current?.executeCommand("startRecording", { mode: "file" });
      }
    } else {
      apiRef.current?.executeCommand("stopRecording", "file");
      await fetch(
        `${API_URL}/api/meetings/${session.meetingId}/recordings/stop`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ recordingId }),
        },
      );
      setIsRecording(false);
    }
  };

  const handleMuteAll = () => {
    apiRef.current?.executeCommand("muteEveryone");
    logEvent("mute_everyone");
  };

  const handleEndForAll = async () => {
    await fetch(`${API_URL}/api/meetings/${session.meetingId}/end`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    apiRef.current?.executeCommand("hangup");
    onEnded();
  };

  const handleLeaveClick = async () => {
    await fetch(`${API_URL}/api/meetings/${session.meetingId}/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    apiRef.current?.executeCommand("hangup");
    onLeave();
  };

  const handleCopyLink = () => {
    const url = `${window.location.origin}/meetings?tab=live&room=${encodeURIComponent(session.roomId)}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim()) return;
    setSavingNote(true);
    try {
      const res = await fetch(`${API_URL}/api/meetings/${session.meetingId}/notes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: "محضر الاجتماع", content: noteContent }),
      });
      if (res.ok) {
        setNotes(await res.json());
        setNoteContent("");
      }
    } finally {
      setSavingNote(false);
    }
  };

  const directJitsiUrl = (() => {
    let base = session.jitsiServerUrl.replace(/\/+$/, "");
    if (base === "http://localhost:8440") base = "https://localhost:8443";
    if (
      typeof window !== "undefined" &&
      (base.includes("localhost") || base.includes("127.0.0.1")) &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      base = `https://${window.location.hostname}:8443`;
    }
    const qs = session.jwt ? `?jwt=${encodeURIComponent(session.jwt)}` : "";
    return `${base}/${encodeURIComponent(session.roomId)}${qs}#config.prejoinPageEnabled=false`;
  })();

  const isInsecureOrigin =
    typeof window !== "undefined" && !window.isSecureContext;

  return (
    <div className="space-y-4">
      {isInsecureOrigin && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300">
          ⚠️ المتصفح يمنع الكاميرا والميكروفون (WebRTC) على عناوين الشبكة غير المشفرة (`http://`). افتح النظام عبر <code className="font-mono">http://localhost:3000</code> أو اضغط زر <strong>فتح في نافذة مستقلة</strong> أدناه.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {meetingTitle}
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {session.roomId}
            </span>
            {isRecording && (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                ● جاري التسجيل (Jibri)
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            الدور: {session.isModerator ? "مشرف الاجتماع (Moderator)" : "مشارك"} •{" "}
            {session.jwt ? "مصادقة JWT مفعّلة" : "دخول مباشر"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={directJitsiUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            🪟 فتح في نافذة مستقلة
          </a>

          <button
            type="button"
            onClick={handleCopyLink}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {copiedLink ? "✓ تم نسخ الرابط" : "🔗 نسخ رابط الاجتماع"}
          </button>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            📝 محضر الاجتماع ({notes.length})
          </button>

          {session.isModerator && session.allowRecording && (
            <button
              type="button"
              onClick={handleToggleRecording}
              className={`rounded-xl px-3 py-2 text-xs font-semibold text-white transition ${
                isRecording
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-indigo-600 hover:bg-indigo-700"
              }`}
            >
              {isRecording ? "⏹ إيقاف التسجيل" : "⏺ بدء التسجيل (Jibri)"}
            </button>
          )}

          {session.isModerator && (
            <button
              type="button"
              onClick={handleMuteAll}
              className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
            >
              🔇 كتم الجميع
            </button>
          )}

          <button
            type="button"
            onClick={handleLeaveClick}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            مغادرة
          </button>

          {session.isModerator && (
            <button
              type="button"
              onClick={handleEndForAll}
              className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              إنهاء للجميع
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={showNotes ? "lg:col-span-8" : "lg:col-span-12"}>
          {loadError ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-right dark:border-amber-800/60 dark:bg-amber-950/30">
              <h4 className="font-bold text-amber-900 dark:text-amber-200">
                خادم Jitsi Meet غير متصل حالياً
              </h4>
              <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">
                {loadError}
              </p>
              <div className="mt-3">
                <a
                  href="https://localhost:8443"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  🔐 فتح https://localhost:8443 لقبول شهادة الأمان المحلية (أول مرة)
                </a>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-900 p-3 text-left text-xs text-emerald-300" dir="ltr">
                docker compose -f docker-compose.jitsi.yml --env-file docker/jitsi/.env up -d
              </pre>
            </div>
          ) : (
            <div
              ref={containerRef}
              className="min-h-[580px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-sm dark:border-slate-800"
            />
          )}
        </div>

        {showNotes && (
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
            <h4 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
              📝 محضر وملاحظات الاجتماع
            </h4>
            <form onSubmit={handleSaveNote} className="mb-4 space-y-2">
              <textarea
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                rows={3}
                placeholder="اكتب قرارات الاجتماع أو المهام..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="submit"
                disabled={savingNote || !noteContent.trim()}
                className="w-full rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingNote ? "جاري الحفظ..." : "إضافة للمحضر"}
              </button>
            </form>

            <div className="flex-1 space-y-2 overflow-y-auto max-h-[380px]">
              {notes.length === 0 ? (
                <p className="text-center text-xs text-slate-400">
                  لا توجد ملاحظات مسجلة بعد
                </p>
              ) : (
                notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/60"
                  >
                    <div className="mb-1 flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {n.authorName || "موظف"}
                      </span>
                      <span>
                        {new Date(n.createdAt).toLocaleTimeString("ar-EG", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                      {n.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
