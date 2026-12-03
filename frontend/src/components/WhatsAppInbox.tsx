"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { API_URL, getStoredToken } from "@/lib/api";
import { WhatsAppQuickComposerModal } from "./WhatsAppQuickComposerModal";

export interface ConversationSummary {
  remote_phone: string;
  remote_name: string | null;
  customer_id: number | null;
  customer_name: string | null;
  customer_avatar_url?: string | null;
  whatsapp_avatar_url?: string | null;
  last_body: string | null;
  last_direction: string;
  last_sent_at: string;
  message_count: string;
  chatwoot_conversation_id?: number | null;
}

export interface WhatsAppMessage {
  id: number;
  remote_phone: string;
  direction: "inbound" | "outbound";
  message_type: string;
  body: string | null;
  media_url: string | null;
  sent_at: string;
}

interface SearchCustomerItem {
  id: number;
  full_name: string;
  phone: string;
  company_name: string | null;
  avatar_url: string | null;
}

interface WhatsAppInboxProps {
  employeeId?: number | null;
  sessionName?: string;
  allowNewChat?: boolean;
  onError?: (msg: string) => void;
  onNotice?: (msg: string) => void;
}

export function WhatsAppInbox({
  employeeId,
  sessionName,
  allowNewChat = true,
  onError,
  onNotice,
}: WhatsAppInboxProps) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [searchConv, setSearchConv] = useState("");
  const [contactAvatar, setContactAvatar] = useState<string | null>(null);

  // Compose + Upload
  const [msgText, setMsgText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video" | "document">(
    "image",
  );
  const [fileName, setFileName] = useState("");
  const [showMediaPanel, setShowMediaPanel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesBoxRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollRef = useRef(false);
  const onErrorRef = useRef(onError);
  const onNoticeRef = useRef(onNotice);
  onErrorRef.current = onError;
  onNoticeRef.current = onNotice;

  // Delete Confirm Modal
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingConv, setDeletingConv] = useState(false);

  // New Chat Modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState("");
  const [newChatText, setNewChatText] = useState("");

  // Create Customer Modal
  const [createCustOpen, setCreateCustOpen] = useState(false);
  const [custFullName, setCustFullName] = useState("");
  const [custCompany, setCustCompany] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [savingCust, setSavingCust] = useState(false);

  // Link Existing Customer Modal
  const [linkCustOpen, setLinkCustOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");
  const [linkResults, setLinkResults] = useState<SearchCustomerItem[]>([]);
  const [searchingCust, setSearchingCust] = useState(false);
  const [quickModalOpen, setQuickModalOpen] = useState(false);

  const apiCall = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T | null> => {
      const token = getStoredToken();
      if (!token) return null;
      const res = await fetch(`${API_URL}/api${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(init?.headers ?? {}),
        },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || `خطأ في الطلب (${res.status})`);
      }
      return (await res.json()) as T;
    },
    [],
  );

  const buildFilterQs = useCallback(() => {
    const params = new URLSearchParams();
    if (sessionName) params.set("sessionName", sessionName);
    else if (employeeId) params.set("employeeId", String(employeeId));
    const s = params.toString();
    return s ? `?${s}` : "";
  }, [employeeId, sessionName]);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiCall<ConversationSummary[]>(
        `/whatsapp/conversations${buildFilterQs()}`,
      );
      if (data) setConversations(data);
    } catch (e) {
      onErrorRef.current?.(e instanceof Error ? e.message : "تعذر تحميل المحادثات");
    }
  }, [apiCall, buildFilterQs]);

  const loadMessages = useCallback(
    async (phone: string) => {
      try {
        const data = await apiCall<WhatsAppMessage[]>(
          `/whatsapp/conversations/${encodeURIComponent(phone)}/messages${buildFilterQs()}`,
        );
        if (data) setMessages(data);
      } catch (e) {
        onErrorRef.current?.(e instanceof Error ? e.message : "تعذر تحميل الرسائل");
      }
    },
    [apiCall, buildFilterQs],
  );

  // Only reset selectedPhone when employeeId or sessionName actually changes
  useEffect(() => {
    const paramPhone =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("phone")
        : null;
    setSelectedPhone(paramPhone || null);
    setMessages([]);
    loadConversations();
  }, [employeeId, sessionName, loadConversations]);

  // Load messages + WA profile picture when selectedPhone changes
  useEffect(() => {
    if (!selectedPhone) {
      setMessages([]);
      setContactAvatar(null);
      return;
    }
    shouldScrollRef.current = true;
    loadMessages(selectedPhone);
    const qs = employeeId ? `&employeeId=${employeeId}` : "";
    apiCall<{ profilePictureURL: string | null }>(
      `/whatsapp/profile-picture?phone=${encodeURIComponent(selectedPhone)}${qs}`,
    )
      .then((res) => setContactAvatar(res?.profilePictureURL ?? null))
      .catch(() => setContactAvatar(null));
  }, [selectedPhone, employeeId, loadMessages, apiCall]);

  // Scroll ONLY the inner messages box when user opens a chat or sends a message
  useEffect(() => {
    if (shouldScrollRef.current && messages.length > 0 && messagesBoxRef.current) {
      shouldScrollRef.current = false;
      messagesBoxRef.current.scrollTop = messagesBoxRef.current.scrollHeight;
    }
  }, [messages.length]);

  // Real-time SSE connection + 5s fallback polling
  useEffect(() => {
    const token = getStoredToken();
    let es: EventSource | null = null;
    if (token && typeof EventSource !== "undefined") {
      es = new EventSource(
        `${API_URL}/api/whatsapp/events?token=${encodeURIComponent(token)}`,
      );
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data) as { remotePhone?: string };
          loadConversations();
          if (selectedPhone && data.remotePhone === selectedPhone) {
            loadMessages(selectedPhone);
          }
        } catch {
          loadConversations();
        }
      };
    }
    const fallback = setInterval(() => {
      loadConversations();
      if (selectedPhone) loadMessages(selectedPhone);
    }, 5000);

    return () => {
      es?.close();
      clearInterval(fallback);
    };
  }, [selectedPhone, loadConversations, loadMessages]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const token = getStoredToken();
    if (!token) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_URL}/api/media/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) {
        throw new Error("فشل رفع الملف");
      }
      const data = (await res.json()) as { url: string };
      setMediaUrl(data.url);
      setFileName(file.name);
      if (file.type.startsWith("video/")) setMediaType("video");
      else if (file.type.startsWith("image/")) setMediaType("image");
      else setMediaType("document");
      setShowMediaPanel(true);
      onNotice?.(`تم رفع الملف (${file.name}) وهو جاهز للإرسال.`);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "فشل رفع الملف");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPhone) return;
    if (!msgText.trim() && !mediaUrl.trim()) return;
    setSending(true);
    try {
      await apiCall<WhatsAppMessage>("/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          phone: selectedPhone,
          text: msgText.trim() || undefined,
          mediaUrl: mediaUrl.trim() || undefined,
          mediaType: mediaUrl.trim() ? mediaType : undefined,
          fileName: fileName || undefined,
          employeeId: employeeId ?? undefined,
        }),
      });
      setMsgText("");
      setMediaUrl("");
      setFileName("");
      setShowMediaPanel(false);
      shouldScrollRef.current = true;
      await Promise.all([loadMessages(selectedPhone), loadConversations()]);
    } catch (err) {
      onErrorRef.current?.(err instanceof Error ? err.message : "تعذر إرسال الرسالة");
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDeleteConversation = async () => {
    if (!selectedPhone) return;
    setDeletingConv(true);
    try {
      await apiCall(
        `/whatsapp/conversations/${encodeURIComponent(selectedPhone)}${buildFilterQs()}`,
        { method: "DELETE" },
      );
      setDeleteConfirmOpen(false);
      setSelectedPhone(null);
      setMessages([]);
      onNoticeRef.current?.("تم حذف المحادثة بنجاح.");
      await loadConversations();
    } catch (err) {
      onErrorRef.current?.(err instanceof Error ? err.message : "فشل حذف المحادثة");
    } finally {
      setDeletingConv(false);
    }
  };

  const handleSyncAvatar = async (customerId: number) => {
    if (!selectedPhone) return;
    try {
      await apiCall(`/whatsapp/customers/${customerId}/sync-avatar`, {
        method: "POST",
        body: JSON.stringify({
          phone: selectedPhone,
          employeeId: employeeId ?? undefined,
        }),
      });
      onNotice?.("تم تحديث صورة العميل في النظام من الواتساب بنجاح.");
      await loadConversations();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "تعذر تحديث صورة العميل");
    }
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPhone || !custFullName.trim()) return;
    setSavingCust(true);
    try {
      await apiCall("/whatsapp/customers/create-and-link", {
        method: "POST",
        body: JSON.stringify({
          fullName: custFullName.trim(),
          phone: selectedPhone,
          companyName: custCompany.trim() || undefined,
          email: custEmail.trim() || undefined,
          employeeId: employeeId ?? undefined,
        }),
      });
      setCreateCustOpen(false);
      setCustFullName("");
      setCustCompany("");
      setCustEmail("");
      onNotice?.("تم تسجيل العميل الجديد وربطه بالمحادثة بنجاح.");
      await loadConversations();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "تعذر تسجيل العميل");
    } finally {
      setSavingCust(false);
    }
  };

  const handleSearchCustomers = async (q: string) => {
    setLinkSearch(q);
    setSearchingCust(true);
    try {
      const res = await apiCall<SearchCustomerItem[]>(
        `/whatsapp/customers/search?q=${encodeURIComponent(q)}`,
      );
      if (res) setLinkResults(res);
    } catch {
      setLinkResults([]);
    } finally {
      setSearchingCust(false);
    }
  };

  const handleLinkCustomer = async (customerId: number) => {
    if (!selectedPhone) return;
    setSavingCust(true);
    try {
      await apiCall("/whatsapp/customers/link", {
        method: "POST",
        body: JSON.stringify({ customerId, phone: selectedPhone }),
      });
      setLinkCustOpen(false);
      onNotice?.("تم ربط المحادثة بالعميل بنجاح.");
      await loadConversations();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "تعذر ربط العميل");
    } finally {
      setSavingCust(false);
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChatPhone.trim() || !newChatText.trim()) return;
    setSending(true);
    try {
      const sent = await apiCall<WhatsAppMessage>("/whatsapp/send", {
        method: "POST",
        body: JSON.stringify({
          phone: newChatPhone.trim(),
          text: newChatText.trim(),
          employeeId: employeeId ?? undefined,
        }),
      });
      setNewChatOpen(false);
      setNewChatPhone("");
      setNewChatText("");
      await loadConversations();
      if (sent?.remote_phone) setSelectedPhone(sent.remote_phone);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "تعذر بدء المحادثة");
    } finally {
      setSending(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = searchConv.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.remote_phone.toLowerCase().includes(q) ||
        (c.customer_name || "").toLowerCase().includes(q) ||
        (c.remote_name || "").toLowerCase().includes(q),
    );
  }, [conversations, searchConv]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.remote_phone === selectedPhone) ?? null,
    [conversations, selectedPhone],
  );

  const headerAvatar =
    activeConv?.customer_avatar_url ||
    contactAvatar ||
    activeConv?.whatsapp_avatar_url ||
    null;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Sidebar Conversations */}
        <div className="flex h-[640px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <div className="space-y-2 border-b border-slate-100 p-3 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                المحادثات ({conversations.length})
              </h2>
              {allowNewChat && (
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  + رسالة جديدة
                </button>
              )}
            </div>
            <input
              type="text"
              value={searchConv}
              onChange={(e) => setSearchConv(e.target.value)}
              placeholder="بحث برقم الهاتف أو اسم العميل..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400 dark:text-slate-500">
                لا توجد محادثات مسجلة حتى الآن.
              </div>
            ) : (
              filteredConversations.map((c) => {
                const active = selectedPhone === c.remote_phone;
                const displayName =
                  c.customer_name || c.remote_name || c.remote_phone;
                const avatar =
                  c.whatsapp_avatar_url || c.customer_avatar_url || null;
                return (
                  <button
                    key={c.remote_phone}
                    type="button"
                    onClick={() => setSelectedPhone(c.remote_phone)}
                    className={`flex w-full items-center gap-3 p-3 text-right transition hover:bg-slate-50 dark:hover:bg-slate-800/70 ${
                      active ? "bg-emerald-50/70 dark:bg-emerald-950/40" : ""
                    }`}
                  >
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={displayName}
                        className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600/15 text-sm font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        {displayName.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {displayName}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {c.message_count}
                        </span>
                      </div>
                      <div
                        className="mt-0.5 text-xs text-slate-500 dark:text-slate-400"
                        dir="ltr"
                      >
                        +{c.remote_phone}
                      </div>
                      <div className="mt-1 truncate text-xs text-slate-600 dark:text-slate-400">
                        {c.last_direction === "outbound" ? "أنت: " : ""}
                        {c.last_body || "📎 وسائط"}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Chat Thread */}
        <div className="flex h-[640px] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
          {!selectedPhone ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400 dark:text-slate-500">
              <div className="mb-2 text-4xl">💬</div>
              <div className="font-medium text-slate-600 dark:text-slate-300">
                اختر محادثة من القائمة أو ابدأ محادثة جديدة
              </div>
            </div>
          ) : (
            <>
              {/* Header with System Avatar + WA Avatar + Customer CRM Actions + Delete */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  {headerAvatar ? (
                    <img
                      src={headerAvatar}
                      alt={selectedPhone}
                      className="h-11 w-11 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white">
                      {(
                        activeConv?.customer_name ||
                        activeConv?.remote_name ||
                        selectedPhone
                      ).charAt(0)}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {activeConv?.customer_name ||
                          activeConv?.remote_name ||
                          selectedPhone}
                      </span>
                      {activeConv?.customer_id ? (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          عميل مسجل
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          غير مسجل
                        </span>
                      )}
                    </div>
                    <div
                      className="text-xs text-slate-500 dark:text-slate-400"
                      dir="ltr"
                    >
                      +{selectedPhone}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {activeConv?.customer_id ? (
                    <>
                      <Link
                        href={`/crm/customers/${activeConv.customer_id}`}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                      >
                        ملف العميل ↗
                      </Link>
                      {contactAvatar && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSyncAvatar(activeConv.customer_id!)
                          }
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          🔄 تحديث صورة العميل
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setCustFullName(activeConv?.remote_name || "");
                          setCreateCustOpen(true);
                        }}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                      >
                        ➕ عميل جديد
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLinkCustOpen(true);
                          handleSearchCustomers("");
                        }}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                      >
                        🔗 ربط بعميل موجود
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                  >
                    🗑️ حذف المحادثة
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div
                ref={messagesBoxRef}
                className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4 dark:bg-slate-950/60"
              >
                {messages.map((m) => {
                  if (m.message_type === "call") {
                    return (
                      <div key={m.id} className="flex justify-center">
                        <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-semibold text-amber-800 shadow-xs dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                          <span>{m.body || "📞 مكالمة واتساب واردة"}</span>
                          <span className="text-[10px] opacity-70">
                            {new Date(m.sent_at).toLocaleTimeString("ar-EG", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  }
                  const isOut = m.direction === "outbound";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${
                        isOut ? "justify-start" : "justify-end"
                      }`}
                    >
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                          isOut
                            ? "bg-emerald-600 text-white"
                            : "border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        }`}
                      >
                        {m.media_url && m.message_type === "image" && (
                          <a
                            href={m.media_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mb-1.5 block"
                          >
                            <img
                              src={m.media_url}
                              alt="attachment"
                              className="max-h-56 rounded-xl object-cover"
                            />
                          </a>
                        )}
                        {m.media_url && m.message_type === "video" && (
                          <video
                            src={m.media_url}
                            controls
                            className="mb-1.5 max-h-56 rounded-xl"
                          />
                        )}
                        {m.media_url &&
                          m.message_type !== "image" &&
                          m.message_type !== "video" && (
                            <a
                              href={m.media_url}
                              target="_blank"
                              rel="noreferrer"
                              className="mb-1.5 block text-xs underline"
                            >
                              📎 فتح / تحميل المرفق
                            </a>
                          )}
                        {m.body && (
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {m.body}
                          </p>
                        )}
                        <div
                          className={`mt-1 text-[10px] ${
                            isOut
                              ? "text-emerald-100"
                              : "text-slate-400 dark:text-slate-400"
                          }`}
                        >
                          {new Date(m.sent_at).toLocaleTimeString("ar-EG", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Compose Form with File Upload + URL + Media Type */}
              <form
                onSubmit={handleSendMessage}
                className="space-y-2 rounded-b-2xl border-t border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                {showMediaPanel && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/60">
                    <select
                      value={mediaType}
                      onChange={(e) =>
                        setMediaType(
                          e.target.value as "image" | "video" | "document",
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="image">🖼️ صورة</option>
                      <option value="video">🎬 فيديو</option>
                      <option value="document">📄 ملف / مرفق</option>
                    </select>
                    <input
                      type="url"
                      value={mediaUrl}
                      onChange={(e) => setMediaUrl(e.target.value)}
                      placeholder="رابط مباشر أو ارفع ملف من جهازك..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      dir="ltr"
                    />
                    {mediaUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setMediaUrl("");
                          setFileName("");
                        }}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        مسح
                      </button>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    title="رفع صورة أو فيديو أو ملف من الجهاز"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {uploading ? "⏳" : "📤"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMediaPanel((v) => !v)}
                    title="إرفاق رابط صورة / فيديو / ملف"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    📎
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickModalOpen(true)}
                    title="الإجراءات السريعة والرسائل المحفوظة"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50"
                  >
                    ✏️
                  </button>
                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder="اكتب رسالتك هنا..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={sending || uploading}
                    className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {sending ? "جاري الإرسال..." : "إرسال"}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Quick Composer Modal */}
      {selectedPhone && (
        <WhatsAppQuickComposerModal
          open={quickModalOpen}
          onClose={() => setQuickModalOpen(false)}
          phone={selectedPhone}
          customerId={activeConv?.customer_id}
          customerName={activeConv?.customer_name || activeConv?.remote_name}
          employeeId={employeeId}
          onInsertText={(text) => setMsgText(text)}
          onSentInvoicePdf={(msg) => {
            onNoticeRef.current?.(msg);
            shouldScrollRef.current = true;
            void loadMessages(selectedPhone);
          }}
          onError={(err) => onErrorRef.current?.(err)}
        />
      )}

      {/* New Chat Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleStartNewChat}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                بدء محادثة واتساب جديدة
              </h3>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                رقم الهاتف (مثال: 01012345678)
              </label>
              <input
                type="text"
                required
                value={newChatPhone}
                onChange={(e) => setNewChatPhone(e.target.value)}
                placeholder="01012345678"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                dir="ltr"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                نص الرسالة
              </label>
              <textarea
                required
                rows={3}
                value={newChatText}
                onChange={(e) => setNewChatText(e.target.value)}
                placeholder="مرحباً، معك فريق الطيب للأثاث المكتبي..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={sending}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {sending ? "جاري الإرسال..." : "إرسال"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create New Customer Modal */}
      {createCustOpen && selectedPhone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateCustomer}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ➕ تسجيل كعميل جديد (+{selectedPhone})
              </h3>
              <button
                type="button"
                onClick={() => setCreateCustOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم العميل الكامل *
              </label>
              <input
                type="text"
                required
                value={custFullName}
                onChange={(e) => setCustFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                اسم الشركة (اختياري)
              </label>
              <input
                type="text"
                value={custCompany}
                onChange={(e) => setCustCompany(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                البريد الإلكتروني (اختياري)
              </label>
              <input
                type="email"
                value={custEmail}
                onChange={(e) => setCustEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                dir="ltr"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateCustOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingCust}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {savingCust ? "جاري الحفظ..." : "حفظ وربط"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Conversation Styled Modal */}
      {deleteConfirmOpen && selectedPhone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-rose-200 bg-white p-6 shadow-2xl dark:border-rose-900/70 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-xl text-rose-600 dark:bg-rose-950/70 dark:text-rose-400">
                🗑️
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  تأكيد حذف المحادثة
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  سيتم حذف جميع الرسائل المحفوظة في النظام مع جهة الاتصال التالية بشكل نهائي:
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {activeConv?.customer_name ||
                  activeConv?.remote_name ||
                  "جهة اتصال"}
              </div>
              <div
                className="mt-0.5 text-xs font-mono text-slate-500 dark:text-slate-400"
                dir="ltr"
              >
                +{selectedPhone}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingConv}
                onClick={() => setDeleteConfirmOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingConv}
                onClick={handleConfirmDeleteConversation}
                className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingConv ? "جاري الحذف..." : "تأكيد الحذف النهائي"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link Existing Customer Modal */}
      {linkCustOpen && selectedPhone && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                🔗 ربط الرقم (+{selectedPhone}) بعميل موجود
              </h3>
              <button
                type="button"
                onClick={() => setLinkCustOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                ✕
              </button>
            </div>
            <input
              type="text"
              value={linkSearch}
              onChange={(e) => handleSearchCustomers(e.target.value)}
              placeholder="ابحث باسم العميل أو الشركة أو الهاتف..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {searchingCust ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  جاري البحث...
                </div>
              ) : linkResults.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  لا توجد نتائج مطابقة.
                </div>
              ) : (
                linkResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    disabled={savingCust}
                    onClick={() => handleLinkCustomer(c.id)}
                    className="flex w-full items-center justify-between p-3 text-right hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {c.full_name}
                      </div>
                      <div className="text-xs text-slate-500" dir="ltr">
                        {c.phone} {c.company_name ? `• ${c.company_name}` : ""}
                      </div>
                    </div>
                    <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      ربط
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
