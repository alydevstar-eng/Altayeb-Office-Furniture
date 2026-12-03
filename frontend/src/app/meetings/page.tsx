"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import {
  JitsiMeetingRoom,
  type JoinSessionInfo,
} from "@/components/JitsiMeetingRoom";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
  type Employee,
} from "@/lib/api";

type TabKey =
  | "overview"
  | "meetings"
  | "live"
  | "recordings"
  | "attendance"
  | "settings";

interface MeetingItem {
  id: number;
  roomId: string;
  title: string;
  description: string | null;
  meetingType: "instant" | "scheduled" | "recurring" | "department" | "private";
  recurrenceRule: "none" | "daily" | "weekly";
  status: "scheduled" | "live" | "ended" | "cancelled";
  scheduledAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number;
  department: string | null;
  accessType: "private" | "department" | "company";
  allowRecording: boolean;
  createdBy: number | null;
  creatorName: string | null;
  participantsCount: number;
  activeInRoomCount: number;
  recordingsCount: number;
  createdAt: string;
}

interface RecordingItem {
  id: number;
  meetingId: number;
  roomId: string;
  title: string;
  fileUrl: string | null;
  fileSizeBytes: number;
  durationSeconds: number;
  status: string;
  department: string | null;
  startedAt: string;
  endedAt: string | null;
  startedByName: string | null;
  participants: string[];
}

interface AttendanceItem {
  id: number;
  meetingId: number;
  meetingTitle: string;
  department: string | null;
  employeeId: number;
  employeeName: string;
  employeeDepartment: string;
  firstJoinedAt: string;
  lastLeftAt: string | null;
  totalDurationSeconds: number;
  joinCount: number;
  isCurrentlyInRoom: boolean;
  hrApproved: boolean;
}

interface PickerEmployee {
  id: number;
  fullName: string;
  username: string;
  department: string;
  role: string;
  roleKey: string;
}

interface MeetingSettings {
  jitsiServerUrl: string;
  jwtAppId: string;
  defaultAllowRecording: boolean;
  defaultAccessType: "private" | "department" | "company";
  requireJwt: boolean;
  autoNotifyInvites: boolean;
  recordingStorageProvider: string;
}

const TABS: Array<{ key: TabKey; label: string; icon: string }> = [
  { key: "overview", label: "نظرة عامة", icon: "📊" },
  { key: "meetings", label: "الاجتماعات", icon: "📅" },
  { key: "live", label: "الاجتماعات المباشرة", icon: "🎥" },
  { key: "recordings", label: "التسجيلات", icon: "🎬" },
  { key: "attendance", label: "الحضور", icon: "🕒" },
  { key: "settings", label: "الإعدادات", icon: "⚙️" },
];

const MEETING_TYPE_LABELS: Record<string, string> = {
  instant: "اجتماع فوري",
  scheduled: "اجتماع مجدول",
  recurring: "اجتماع متكرر",
  department: "اجتماع قسم",
  private: "اجتماع خاص",
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  live: {
    label: "مباشر الآن",
    cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  scheduled: {
    label: "مجدول",
    cls: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
  },
  ended: {
    label: "منتهي",
    cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
  cancelled: {
    label: "ملغي",
    cls: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  },
};

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "0 د";
  const mins = Math.floor(seconds / 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return hrs > 0 ? `${hrs} س ${remMins} د` : `${mins} د`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export default function MeetingsCenterPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [overview, setOverview] = useState<{
    stats: {
      liveCount: number;
      scheduledCount: number;
      endedCount: number;
      recordingsCount: number;
      attendanceMinutes: number;
    };
    liveMeetings: MeetingItem[];
    upcomingMeetings: MeetingItem[];
  } | null>(null);
  const [meetings, setMeetings] = useState<MeetingItem[]>([]);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceItem[]>([]);
  const [settings, setSettings] = useState<MeetingSettings | null>(null);
  const [pickerEmployees, setPickerEmployees] = useState<PickerEmployee[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);

  // Filters
  const [meetingSearch, setMeetingSearch] = useState("");
  const [meetingStatusFilter, setMeetingStatusFilter] = useState("");
  const [recordingSearch, setRecordingSearch] = useState("");
  const [recordingDept, setRecordingDept] = useState("");

  // Live room state
  const [activeSession, setActiveSession] = useState<JoinSessionInfo | null>(null);
  const [activeMeetingTitle, setActiveMeetingTitle] = useState<string>("");

  // Recording player modal
  const [playingRecording, setPlayingRecording] = useState<RecordingItem | null>(null);

  // Create meeting modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formType, setFormType] = useState<
    "instant" | "scheduled" | "recurring" | "department" | "private"
  >("scheduled");
  const [formRecurrence, setFormRecurrence] = useState<"none" | "daily" | "weekly">("none");
  const [formScheduledAt, setFormScheduledAt] = useState("");
  const [formDuration, setFormDuration] = useState(60);
  const [formDepartment, setFormDepartment] = useState("");
  const [formAccess, setFormAccess] = useState<"private" | "department" | "company">("private");
  const [formAllowRecording, setFormAllowRecording] = useState(true);
  const [formParticipantIds, setFormParticipantIds] = useState<number[]>([]);

  useEffect(() => {
    const t = getStoredToken();
    const emp = getStoredEmployee();
    if (!t || !emp) {
      clearStoredAuth();
      router.replace("/login");
      return;
    }
    setToken(t);
    setEmployee(emp);

    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as TabKey | null;
    if (tabParam && TABS.some((item) => item.key === tabParam)) {
      setActiveTab(tabParam);
    }
  }, [router]);

  const authFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      if (!token) throw new Error("Unauthenticated");
      const res = await fetch(`${API_URL}/api${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(init?.headers || {}),
        },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        throw new Error("Unauthorized");
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "حدث خطأ في الاتصال بالخادم");
      }
      return res.json();
    },
    [token, router],
  );

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [ov, list, recs, att, sett, empData] = await Promise.all([
        authFetch("/meetings/overview"),
        authFetch("/meetings"),
        authFetch("/meetings/recordings/archive"),
        authFetch("/meetings/attendance/report"),
        authFetch("/meetings/settings"),
        authFetch("/meetings/employees"),
      ]);
      setOverview(ov);
      setMeetings(list);
      setRecordings(recs);
      setAttendance(att);
      setSettings(sett);
      setPickerEmployees(empData.employees || []);
      setDepartments(empData.departments || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحميل بيانات الاجتماعات");
    } finally {
      setLoading(false);
    }
  }, [token, authFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleJoinMeeting = useCallback(
    async (meeting: MeetingItem) => {
      try {
        setError(null);
        const session = (await authFetch(`/meetings/${meeting.id}/join`, {
          method: "POST",
        })) as JoinSessionInfo;
        setActiveSession(session);
        setActiveMeetingTitle(meeting.title);
        setActiveTab("live");
      } catch (e) {
        setError(e instanceof Error ? e.message : "تعذر دخول الاجتماع");
      }
    },
    [authFetch],
  );

  // Auto-join if ?room= is passed in URL
  useEffect(() => {
    if (!token || meetings.length === 0 || activeSession) return;
    const roomParam = new URLSearchParams(window.location.search).get("room");
    if (roomParam) {
      const target = meetings.find((m) => m.roomId === roomParam && m.status !== "ended");
      if (target) {
        handleJoinMeeting(target);
      }
    }
  }, [token, meetings, activeSession, handleJoinMeeting]);

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await authFetch("/meetings", {
        method: "POST",
        body: JSON.stringify({
          title: formTitle,
          description: formDescription,
          meetingType: formType,
          recurrenceRule: formType === "recurring" ? formRecurrence : "none",
          scheduledAt: formScheduledAt || null,
          durationMinutes: Number(formDuration) || 60,
          department: formDepartment || null,
          accessType: formAccess,
          allowRecording: formAllowRecording,
          participantIds: formParticipantIds,
        }),
      });
      setShowCreateModal(false);
      setFormTitle("");
      setFormDescription("");
      setFormParticipantIds([]);
      setSuccess("تم إنشاء الاجتماع بنجاح وإرسال الدعوات للمشاركين");
      await loadAll();
      if (formType === "instant" && created?.id) {
        handleJoinMeeting(created);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إنشاء الاجتماع");
    } finally {
      setCreating(false);
    }
  };

  const handleStartInstant = async () => {
    try {
      setError(null);
      const created = await authFetch("/meetings", {
        method: "POST",
        body: JSON.stringify({
          title: `اجتماع سريع - ${employee?.fullName || "الإدارة"}`,
          meetingType: "instant",
          accessType: "company",
          allowRecording: true,
        }),
      });
      await loadAll();
      if (created?.id) {
        handleJoinMeeting(created);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر بدء الاجتماع الفوري");
    }
  };

  const handleDeleteRecording = async (recordingId: number) => {
    if (!confirm("هل أنت متأكد من حذف هذا التسجيل؟")) return;
    try {
      await authFetch(`/meetings/recordings/${recordingId}`, {
        method: "DELETE",
      });
      setSuccess("تم حذف التسجيل وتسجيل العملية في سجل التدقيق");
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حذف التسجيل");
    }
  };

  const handleToggleHrApprove = async (item: AttendanceItem) => {
    try {
      await authFetch(`/meetings/attendance/${item.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ approved: !item.hrApproved }),
      });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر تحديث اعتماد الحضور");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const updated = await authFetch("/meetings/settings", {
        method: "PATCH",
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setSuccess("تم حفظ إعدادات وحدة الاجتماعات بنجاح");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حفظ الإعدادات");
    }
  };

  const filteredMeetings = useMemo(() => {
    return meetings.filter((m) => {
      if (meetingStatusFilter && m.status !== meetingStatusFilter) return false;
      if (
        meetingSearch.trim() &&
        !m.title.toLowerCase().includes(meetingSearch.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [meetings, meetingStatusFilter, meetingSearch]);

  const filteredRecordings = useMemo(() => {
    return recordings.filter((r) => {
      if (recordingDept && r.department !== recordingDept) return false;
      if (recordingSearch.trim()) {
        const q = recordingSearch.trim().toLowerCase();
        const matchTitle = r.title.toLowerCase().includes(q);
        const matchParticipant = r.participants.some((p) =>
          p.toLowerCase().includes(q),
        );
        if (!matchTitle && !matchParticipant) return false;
      }
      return true;
    });
  }, [recordings, recordingDept, recordingSearch]);

  const isAdminOrHr = employee?.roleKey === "gm" || employee?.roleKey === "hr";

  if (loading && !overview) {
    return (
      <div className="p-6">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            🎥 مركز الاجتماعات والتعاون (Meetings Center)
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            اجتماعات داخلية آمنة بـ Jitsi + JWT، تسجيل مركزي عبر Jibri، ومتابعة حضور الموظفين
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleStartInstant}
            className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            ⚡ اجتماع فوري الآن
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            + إنشاء / جدولة اجتماع
          </button>
        </div>
      </div>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {/* 6 Navigation Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                isActive
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
              {tab.key === "live" && (overview?.stats.liveCount ?? 0) > 0 && (
                <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] text-white">
                  {overview?.stats.liveCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeTab === "overview" && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">اجتماعات مباشرة الآن</div>
              <div className="mt-2 text-2xl font-extrabold text-emerald-600">
                {overview.stats.liveCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">اجتماعات قادمة</div>
              <div className="mt-2 text-2xl font-extrabold text-sky-600">
                {overview.stats.scheduledCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">التسجيلات المؤرشفة</div>
              <div className="mt-2 text-2xl font-extrabold text-indigo-600">
                {overview.stats.recordingsCount}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي دقائق الحضور</div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {overview.stats.attendanceMinutes} د
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Live now */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
                🔴 اجتماعات جارية الآن
              </h2>
              {overview.liveMeetings.length === 0 ? (
                <p className="text-sm text-slate-400">لا توجد اجتماعات مباشرة حالياً</p>
              ) : (
                <div className="space-y-3">
                  {overview.liveMeetings.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{m.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {m.department || "عام"} • {m.activeInRoomCount} متصل الآن
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleJoinMeeting(m)}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        دخول الآن
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
                📅 الاجتماعات القادمة
              </h2>
              {overview.upcomingMeetings.length === 0 ? (
                <p className="text-sm text-slate-400">لا توجد اجتماعات مجدولة قادمة</p>
              ) : (
                <div className="space-y-3">
                  {overview.upcomingMeetings.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{m.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {m.scheduledAt
                            ? new Date(m.scheduledAt).toLocaleString("ar-EG")
                            : "غير محدد"}{" "}
                          • {m.durationMinutes} دقيقة
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleJoinMeeting(m)}
                        className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        بدء / دخول
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. MEETINGS TAB */}
      {activeTab === "meetings" && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={meetingSearch}
                onChange={(e) => setMeetingSearch(e.target.value)}
                placeholder="بحث باسم الاجتماع..."
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <select
                value={meetingStatusFilter}
                onChange={(e) => setMeetingStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">كل الحالات</option>
                <option value="live">مباشر الآن</option>
                <option value="scheduled">مجدول</option>
                <option value="ended">منتهي</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-2">الاجتماع</th>
                  <th className="py-3 px-2">النوع</th>
                  <th className="py-3 px-2">القسم</th>
                  <th className="py-3 px-2">الموعد</th>
                  <th className="py-3 px-2">المدعوون</th>
                  <th className="py-3 px-2">الحالة</th>
                  <th className="py-3 px-2">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMeetings.map((m) => {
                  const badge = STATUS_BADGE[m.status] || STATUS_BADGE.scheduled;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-2">
                        <div className="font-bold text-slate-900 dark:text-white">{m.title}</div>
                        <div className="font-mono text-xs text-slate-400">{m.roomId}</div>
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                        {MEETING_TYPE_LABELS[m.meetingType] || m.meetingType}
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                        {m.department || "الكل"}
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                        {m.scheduledAt ? new Date(m.scheduledAt).toLocaleString("ar-EG") : "فوري"}
                      </td>
                      <td className="py-3 px-2 text-xs">{m.participantsCount}</td>
                      <td className="py-3 px-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-2">
                        {m.status !== "ended" && m.status !== "cancelled" ? (
                          <button
                            type="button"
                            onClick={() => handleJoinMeeting(m)}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            دخول الغرفة
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">منتهي</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. LIVE MEETINGS TAB */}
      {activeTab === "live" && token && (
        <div className="space-y-4">
          {activeSession ? (
            <JitsiMeetingRoom
              session={activeSession}
              meetingTitle={activeMeetingTitle}
              token={token}
              onLeave={() => {
                setActiveSession(null);
                loadAll();
              }}
              onEnded={() => {
                setActiveSession(null);
                setSuccess("تم إنهاء الاجتماع للجميع");
                loadAll();
              }}
            />
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-4xl">🎥</div>
              <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                اختر اجتماعاً للدخول أو ابدأ اجتماعاً فورياً
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                سيتم توليد رمز أمان JWT تلقائياً باسمك وصلاحياتك داخل الغرفة
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={handleStartInstant}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  ⚡ بدء اجتماع فوري الآن
                </button>
                {meetings
                  .filter((m) => m.status !== "ended" && m.status !== "cancelled")
                  .slice(0, 4)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleJoinMeeting(m)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      دخول: {m.title}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. RECORDINGS ARCHIVE TAB */}
      {activeTab === "recordings" && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={recordingSearch}
              onChange={(e) => setRecordingSearch(e.target.value)}
              placeholder="بحث باسم الاجتماع أو اسم الموظف..."
              className="w-64 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <select
              value={recordingDept}
              onChange={(e) => setRecordingDept(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">كل الأقسام</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {filteredRecordings.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              لا توجد تسجيلات مطابقة حالياً
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-2">اسم الاجتماع</th>
                    <th className="py-3 px-2">التاريخ</th>
                    <th className="py-3 px-2">المدة</th>
                    <th className="py-3 px-2">المشاركون</th>
                    <th className="py-3 px-2">الحجم</th>
                    <th className="py-3 px-2">الحالة</th>
                    <th className="py-3 px-2">التسجيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRecordings.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-2 font-semibold text-slate-900 dark:text-white">
                        {rec.title}
                        <div className="text-xs font-normal text-slate-400">
                          {rec.department || "عام"}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                        {new Date(rec.startedAt).toLocaleString("ar-EG")}
                      </td>
                      <td className="py-3 px-2 text-xs">
                        {formatDuration(rec.durationSeconds)}
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                        {rec.participants.slice(0, 3).join("، ")}
                        {rec.participants.length > 3 && ` (+${rec.participants.length - 3})`}
                      </td>
                      <td className="py-3 px-2 text-xs">{formatBytes(rec.fileSizeBytes)}</td>
                      <td className="py-3 px-2 text-xs">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                          {rec.status === "completed"
                            ? "مكتمل"
                            : rec.status === "uploading"
                              ? "جاري الرفع"
                              : rec.status === "recording"
                                ? "جاري التسجيل"
                                : "فشل"}
                        </span>
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center gap-2">
                          {rec.fileUrl ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setPlayingRecording(rec)}
                                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                ▶ تشغيل
                              </button>
                              <a
                                href={rec.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                              >
                                تنزيل
                              </a>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">بانتظار الملف</span>
                          )}
                          {isAdminOrHr && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRecording(rec.id)}
                              className="rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              حذف
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. ATTENDANCE TAB */}
      {activeTab === "attendance" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
            🕒 سجل حضور الاجتماعات ومدة المشاركة
          </h2>
          {attendance.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              لا توجد سجلات حضور بعد
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-2">الموظف</th>
                    <th className="py-3 px-2">الاجتماع</th>
                    <th className="py-3 px-2">وقت الدخول</th>
                    <th className="py-3 px-2">وقت الخروج</th>
                    <th className="py-3 px-2">إجمالي المدة</th>
                    <th className="py-3 px-2">مرات الدخول</th>
                    <th className="py-3 px-2">اعتماد HR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {attendance.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-2 font-semibold text-slate-900 dark:text-white">
                        {a.employeeName}
                        <div className="text-xs font-normal text-slate-400">
                          {a.employeeDepartment}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-xs">{a.meetingTitle}</td>
                      <td className="py-3 px-2 text-xs">
                        {new Date(a.firstJoinedAt).toLocaleTimeString("ar-EG", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-3 px-2 text-xs">
                        {a.isCurrentlyInRoom ? (
                          <span className="text-emerald-600 font-semibold">متواجد الآن</span>
                        ) : a.lastLeftAt ? (
                          new Date(a.lastLeftAt).toLocaleTimeString("ar-EG", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-2 text-xs font-semibold">
                        {formatDuration(a.totalDurationSeconds)}
                      </td>
                      <td className="py-3 px-2 text-xs">{a.joinCount}</td>
                      <td className="py-3 px-2">
                        {isAdminOrHr ? (
                          <button
                            type="button"
                            onClick={() => handleToggleHrApprove(a)}
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              a.hrApproved
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {a.hrApproved ? "✓ معتمد" : "اعتماد"}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {a.hrApproved ? "معتمد" : "بانتظار الاعتماد"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 6. SETTINGS TAB */}
      {activeTab === "settings" && settings && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              ⚙️ إعدادات خادم Jitsi والتسجيل
            </h2>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                رابط خادم Jitsi Meet
              </label>
              <input
                type="text"
                dir="ltr"
                value={settings.jitsiServerUrl}
                onChange={(e) =>
                  setSettings({ ...settings, jitsiServerUrl: e.target.value })
                }
                disabled={!isAdminOrHr}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                JWT App ID
              </label>
              <input
                type="text"
                dir="ltr"
                value={settings.jwtAppId}
                onChange={(e) =>
                  setSettings({ ...settings, jwtAppId: e.target.value })
                }
                disabled={!isAdminOrHr}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="space-y-2 pt-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.requireJwt}
                  onChange={(e) =>
                    setSettings({ ...settings, requireJwt: e.target.checked })
                  }
                  disabled={!isAdminOrHr}
                />
                <span>إلزامية المصادقة بـ JWT لمنع الروابط العامة</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.defaultAllowRecording}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      defaultAllowRecording: e.target.checked,
                    })
                  }
                  disabled={!isAdminOrHr}
                />
                <span>السماح بالتسجيل المركزي (Jibri) افتراضياً</span>
              </label>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.autoNotifyInvites}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      autoNotifyInvites: e.target.checked,
                    })
                  }
                  disabled={!isAdminOrHr}
                />
                <span>إرسال إشعارات تلقائية للموظفين المدعوين</span>
              </label>
            </div>

            {isAdminOrHr && (
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                حفظ الإعدادات
              </button>
            )}
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              🔐 مصفوفة الصلاحيات المطبقة
            </h2>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li>• <strong>المدير العام / HR:</strong> عرض جميع الاجتماعات والتسجيلات، حذف التسجيلات، اعتماد الحضور، وتعديل الإعدادات.</li>
              <li>• <strong>مديرو الأقسام (المبيعات / التسويق):</strong> إنشاء الاجتماعات، الإشراف (Moderator)، بدء/إيقاف التسجيل، وكتم/إنهاء الاجتماعات.</li>
              <li>• <strong>الموظف:</strong> حضور الاجتماعات المدعو إليها أو اجتماعات قسمه والشركة، عرض تسجيلات اجتماعاته، ومتابعة سجل حضوره.</li>
            </ul>
          </div>
        </div>
      )}

      {/* CREATE MEETING MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                إنشاء / جدولة اجتماع جديد
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateMeeting} className="space-y-4 text-sm">
              <div>
                <label className="mb-1 block font-semibold">اسم الاجتماع *</label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: اجتماع المبيعات الأسبوعي"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold">وصف الاجتماع</label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">نوع الاجتماع</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as typeof formType)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="instant">فوري (يبدأ فوراً)</option>
                    <option value="scheduled">مجدول</option>
                    <option value="recurring">متكرر</option>
                    <option value="department">اجتماع قسم</option>
                    <option value="private">اجتماع خاص</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold">نطاق الوصول</label>
                  <select
                    value={formAccess}
                    onChange={(e) => setFormAccess(e.target.value as typeof formAccess)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="private">خاص بالمدعوين فقط</option>
                    <option value="department">متاح للقسم</option>
                    <option value="company">متاح لكل الشركة</option>
                  </select>
                </div>

                {formType !== "instant" && (
                  <div>
                    <label className="mb-1 block font-semibold">تاريخ ووقت الاجتماع</label>
                    <input
                      type="datetime-local"
                      value={formScheduledAt}
                      onChange={(e) => setFormScheduledAt(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                )}

                {formType === "recurring" && (
                  <div>
                    <label className="mb-1 block font-semibold">التكرار</label>
                    <select
                      value={formRecurrence}
                      onChange={(e) =>
                        setFormRecurrence(e.target.value as typeof formRecurrence)
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="daily">يومي</option>
                      <option value="weekly">أسبوعي</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-semibold">المدة المقترحة (دقيقة)</label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    value={formDuration}
                    onChange={(e) => setFormDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold">القسم المستهدف</label>
                  <select
                    value={formDepartment}
                    onChange={(e) => setFormDepartment(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">بدون تحديد قسم</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formAllowRecording}
                  onChange={(e) => setFormAllowRecording(e.target.checked)}
                />
                <span>السماح بتسجيل الاجتماع (Jibri)</span>
              </label>

              <div>
                <label className="mb-1 block font-semibold">
                  دعوة الموظفين ({formParticipantIds.length} محدد)
                </label>
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800">
                  {pickerEmployees.map((emp) => {
                    const checked = formParticipantIds.includes(emp.id);
                    return (
                      <label
                        key={emp.id}
                        className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1 hover:bg-white dark:hover:bg-slate-700"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setFormParticipantIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== emp.id)
                                  : [...prev, emp.id],
                              );
                            }}
                          />
                          <span>{emp.fullName}</span>
                        </div>
                        <span className="text-xs text-slate-400">{emp.department}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-indigo-600 px-5 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {creating ? "جاري الإنشاء..." : "إنشاء الاجتماع"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIDEO PLAYER MODAL */}
      {playingRecording && playingRecording.fileUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-4xl rounded-2xl bg-slate-900 p-4 text-white shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-bold">{playingRecording.title}</h3>
              <button
                type="button"
                onClick={() => setPlayingRecording(null)}
                className="rounded-lg bg-slate-800 px-3 py-1 text-sm hover:bg-slate-700"
              >
                إغلاق ✕
              </button>
            </div>
            <video
              src={playingRecording.fileUrl}
              controls
              autoPlay
              className="max-h-[70vh] w-full rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}
