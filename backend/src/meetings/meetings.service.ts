import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { type RoleKey, type TokenPayload } from '../auth/auth.service';
import { CloudinaryService, type UploadedFilePayload } from '../cloudinary/cloudinary.service';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

const MANAGER_ROLES: ReadonlySet<RoleKey> = new Set([
  'gm',
  'hr',
  'sales_manager',
  'marketing_manager',
]);

export interface CreateMeetingDto {
  title: string;
  description?: string;
  meetingType?: 'instant' | 'scheduled' | 'recurring' | 'department' | 'private';
  recurrenceRule?: 'none' | 'daily' | 'weekly';
  scheduledAt?: string | null;
  durationMinutes?: number;
  department?: string | null;
  accessType?: 'private' | 'department' | 'company';
  allowRecording?: boolean;
  participantIds?: number[];
}

export interface UpdateMeetingSettingsDto {
  jitsiServerUrl?: string;
  jwtAppId?: string;
  defaultAllowRecording?: boolean;
  defaultAccessType?: 'private' | 'department' | 'company';
  requireJwt?: boolean;
  autoNotifyInvites?: boolean;
  recordingStorageProvider?: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

@Injectable()
export class MeetingsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly configService: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  private isManager(roleKey: RoleKey): boolean {
    return MANAGER_ROLES.has(roleKey);
  }

  private generateRoomId(title: string): string {
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20);
    const suffix = randomBytes(4).toString('hex');
    return `altayeb-${slug || 'room'}-${suffix}`;
  }

  private signJitsiJwt(params: {
    appId: string;
    secret: string;
    jitsiServerUrl: string;
    roomId: string;
    user: {
      id: number;
      name: string;
      email: string | null;
      avatar: string | null;
      moderator: boolean;
    };
  }): string {
    const now = Math.floor(Date.now() / 1000);
    let sub = 'meet.jitsi';
    try {
      sub = new URL(params.jitsiServerUrl).hostname || 'meet.jitsi';
    } catch {
      sub = 'meet.jitsi';
    }

    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = {
      aud: params.appId,
      iss: params.appId,
      sub,
      room: params.roomId,
      iat: now,
      nbf: now - 10,
      exp: now + 4 * 3600,
      context: {
        user: {
          id: String(params.user.id),
          name: params.user.name,
          email: params.user.email || undefined,
          avatar: params.user.avatar || undefined,
          moderator: params.user.moderator,
        },
        features: {
          recording: params.user.moderator,
          livestreaming: false,
          'screen-sharing': true,
        },
      },
    };

    const headerB64 = base64UrlEncode(JSON.stringify(header));
    const payloadB64 = base64UrlEncode(JSON.stringify(payload));
    const signingInput = `${headerB64}.${payloadB64}`;
    const sig = createHmac('sha256', params.secret).update(signingInput).digest();
    return `${signingInput}.${base64UrlEncode(sig)}`;
  }

  private async getEmployeeById(employeeId: number) {
    const res = await this.db.query<{
      id: number;
      full_name: string;
      username: string;
      email: string | null;
      avatar_url: string | null;
      department: string;
      role_key: RoleKey;
    }>(
      `SELECT id, full_name, username, email, avatar_url, department, role_key
       FROM employees
       WHERE id = $1
       LIMIT 1`,
      [employeeId],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('الموظف غير موجود');
    }
    return res.rows[0];
  }

  async getSettings() {
    const res = await this.db.query<{
      id: number;
      jitsi_server_url: string;
      jwt_app_id: string;
      default_allow_recording: boolean;
      default_access_type: string;
      require_jwt: boolean;
      auto_notify_invites: boolean;
      recording_storage_provider: string;
      updated_at: Date;
    }>(`SELECT * FROM meeting_settings WHERE id = 1`);

    const row = res.rows[0];
    return {
      jitsiServerUrl:
        this.configService.get<string>('JITSI_PUBLIC_URL') ||
        row?.jitsi_server_url ||
        'https://localhost:8443',
      jwtAppId:
        this.configService.get<string>('JITSI_APP_ID') ||
        row?.jwt_app_id ||
        'altayeb_meetings',
      defaultAllowRecording: row?.default_allow_recording ?? true,
      defaultAccessType: row?.default_access_type ?? 'private',
      requireJwt: row?.require_jwt ?? true,
      autoNotifyInvites: row?.auto_notify_invites ?? true,
      recordingStorageProvider: row?.recording_storage_provider ?? 'cloudinary',
      updatedAt: row?.updated_at?.toISOString() ?? null,
    };
  }

  async updateSettings(actor: TokenPayload, dto: UpdateMeetingSettingsDto) {
    if (actor.roleKey !== 'gm' && actor.roleKey !== 'hr') {
      throw new ForbiddenException('تعديل إعدادات الاجتماعات متاح للمدير العام أو الموارد البشرية فقط');
    }

    await this.db.query(
      `UPDATE meeting_settings
       SET jitsi_server_url = COALESCE($1, jitsi_server_url),
           jwt_app_id = COALESCE($2, jwt_app_id),
           default_allow_recording = COALESCE($3, default_allow_recording),
           default_access_type = COALESCE($4, default_access_type),
           require_jwt = COALESCE($5, require_jwt),
           auto_notify_invites = COALESCE($6, auto_notify_invites),
           recording_storage_provider = COALESCE($7, recording_storage_provider),
           updated_by = $8,
           updated_at = NOW()
       WHERE id = 1`,
      [
        dto.jitsiServerUrl ?? null,
        dto.jwtAppId ?? null,
        dto.defaultAllowRecording ?? null,
        dto.defaultAccessType ?? null,
        dto.requireJwt ?? null,
        dto.autoNotifyInvites ?? null,
        dto.recordingStorageProvider ?? null,
        actor.sub,
      ],
    );

    await this.audit.log({
      actor,
      category: 'permissions',
      action: 'update_meeting_settings',
      entityType: 'meeting_settings',
      entityId: 1,
      summary: 'تحديث إعدادات وحدة الاجتماعات والتسجيل',
      afterData: dto as Record<string, unknown>,
    });

    return this.getSettings();
  }

  async listEmployeesForPicker() {
    const res = await this.db.query<{
      id: number;
      full_name: string;
      username: string;
      department: string;
      role: string;
      role_key: string;
      avatar_url: string | null;
    }>(
      `SELECT id, full_name, username, department, role, role_key, avatar_url
       FROM employees
       ORDER BY full_name ASC`,
    );
    const departments = Array.from(
      new Set(res.rows.map((e) => e.department).filter(Boolean)),
    );
    return {
      employees: res.rows.map((e) => ({
        id: e.id,
        fullName: e.full_name,
        username: e.username,
        department: e.department,
        role: e.role,
        roleKey: e.role_key,
        avatarUrl: e.avatar_url,
      })),
      departments,
    };
  }

  async getOverview(actor: TokenPayload) {
    const emp = await this.getEmployeeById(actor.sub);
    const canViewAll = actor.roleKey === 'gm' || actor.roleKey === 'hr';

    const statsRes = await this.db.query<{
      live_count: string;
      scheduled_count: string;
      ended_count: string;
      recordings_count: string;
      attendance_minutes: string;
    }>(
      `SELECT
         (SELECT COUNT(*) FROM meetings WHERE status = 'live') AS live_count,
         (SELECT COUNT(*) FROM meetings WHERE status = 'scheduled') AS scheduled_count,
         (SELECT COUNT(*) FROM meetings WHERE status = 'ended') AS ended_count,
         (SELECT COUNT(*) FROM meeting_recordings WHERE status = 'completed') AS recordings_count,
         (SELECT COALESCE(SUM(total_duration_seconds), 0) / 60 FROM meeting_attendance) AS attendance_minutes`,
    );

    const meetings = await this.listMeetings(actor, {});
    const liveMeetings = meetings.filter((m) => m.status === 'live');
    const upcomingMeetings = meetings
      .filter((m) => m.status === 'scheduled')
      .slice(0, 6);

    const row = statsRes.rows[0];
    return {
      stats: {
        liveCount: Number(row?.live_count ?? 0),
        scheduledCount: Number(row?.scheduled_count ?? 0),
        endedCount: Number(row?.ended_count ?? 0),
        recordingsCount: Number(row?.recordings_count ?? 0),
        attendanceMinutes: Math.round(Number(row?.attendance_minutes ?? 0)),
      },
      liveMeetings,
      upcomingMeetings,
      scope: canViewAll ? 'all' : emp.department,
    };
  }

  async listMeetings(
    actor: TokenPayload,
    filters: { status?: string; type?: string; department?: string; search?: string },
  ) {
    const emp = await this.getEmployeeById(actor.sub);
    const canViewAll = actor.roleKey === 'gm' || actor.roleKey === 'hr';

    const params: unknown[] = [];
    const where: string[] = [];

    if (!canViewAll) {
      params.push(actor.sub);
      const subIdx = params.length;
      params.push(emp.department);
      const deptIdx = params.length;
      where.push(
        `(m.created_by = $${subIdx}
          OR m.access_type = 'company'
          OR (m.access_type = 'department' AND m.department = $${deptIdx})
          OR EXISTS (SELECT 1 FROM meeting_invitations mi WHERE mi.meeting_id = m.id AND mi.employee_id = $${subIdx})
          OR EXISTS (SELECT 1 FROM meeting_participants mp WHERE mp.meeting_id = m.id AND mp.employee_id = $${subIdx}))`,
      );
    }

    if (filters.status) {
      params.push(filters.status);
      where.push(`m.status = $${params.length}`);
    }
    if (filters.type) {
      params.push(filters.type);
      where.push(`m.meeting_type = $${params.length}`);
    }
    if (filters.department) {
      params.push(filters.department);
      where.push(`m.department = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search.trim()}%`);
      where.push(`(m.title ILIKE $${params.length} OR COALESCE(m.description, '') ILIKE $${params.length})`);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.db.query<{
      id: number;
      room_id: string;
      title: string;
      description: string | null;
      meeting_type: string;
      recurrence_rule: string;
      status: string;
      scheduled_at: Date | null;
      started_at: Date | null;
      ended_at: Date | null;
      duration_minutes: number;
      department: string | null;
      access_type: string;
      allow_recording: boolean;
      created_by: number | null;
      creator_name: string | null;
      participants_count: string;
      active_in_room_count: string;
      recordings_count: string;
      created_at: Date;
    }>(
      `SELECT m.*,
              e.full_name AS creator_name,
              (SELECT COUNT(*) FROM meeting_participants mp WHERE mp.meeting_id = m.id) AS participants_count,
              (SELECT COUNT(*) FROM meeting_attendance ma WHERE ma.meeting_id = m.id AND ma.is_currently_in_room = TRUE) AS active_in_room_count,
              (SELECT COUNT(*) FROM meeting_recordings mr WHERE mr.meeting_id = m.id) AS recordings_count
       FROM meetings m
       LEFT JOIN employees e ON e.id = m.created_by
       ${whereClause}
       ORDER BY
         CASE WHEN m.status = 'live' THEN 0 WHEN m.status = 'scheduled' THEN 1 ELSE 2 END,
         COALESCE(m.scheduled_at, m.created_at) DESC`,
      params,
    );

    return res.rows.map((r) => ({
      id: r.id,
      roomId: r.room_id,
      title: r.title,
      description: r.description,
      meetingType: r.meeting_type,
      recurrenceRule: r.recurrence_rule,
      status: r.status,
      scheduledAt: r.scheduled_at ? r.scheduled_at.toISOString() : null,
      startedAt: r.started_at ? r.started_at.toISOString() : null,
      endedAt: r.ended_at ? r.ended_at.toISOString() : null,
      durationMinutes: r.duration_minutes,
      department: r.department,
      accessType: r.access_type,
      allowRecording: r.allow_recording,
      createdBy: r.created_by,
      creatorName: r.creator_name,
      participantsCount: Number(r.participants_count ?? 0),
      activeInRoomCount: Number(r.active_in_room_count ?? 0),
      recordingsCount: Number(r.recordings_count ?? 0),
      createdAt: r.created_at.toISOString(),
    }));
  }

  async createMeeting(actor: TokenPayload, dto: CreateMeetingDto) {
    if (!dto.title || !dto.title.trim()) {
      throw new BadRequestException('اسم الاجتماع مطلوب');
    }

    const settings = await this.getSettings();
    const meetingType = dto.meetingType || 'scheduled';
    const isInstant = meetingType === 'instant';
    const status = isInstant ? 'live' : 'scheduled';
    const roomId = this.generateRoomId(dto.title);
    const accessType =
      dto.accessType ||
      (meetingType === 'department' ? 'department' : (settings.defaultAccessType as 'private' | 'department' | 'company'));
    const allowRecording =
      dto.allowRecording ?? settings.defaultAllowRecording;

    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : isInstant ? new Date() : null;
    if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
      throw new BadRequestException('تاريخ ووقت الاجتماع غير صالح');
    }

    const insertRes = await this.db.query<{ id: number }>(
      `INSERT INTO meetings (
         room_id, title, description, meeting_type, recurrence_rule,
         status, scheduled_at, started_at, duration_minutes, department,
         access_type, allow_recording, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        roomId,
        dto.title.trim(),
        dto.description?.trim() || null,
        meetingType,
        dto.recurrenceRule || 'none',
        status,
        scheduledAt,
        isInstant ? new Date() : null,
        dto.durationMinutes || 60,
        dto.department?.trim() || null,
        accessType,
        allowRecording,
        actor.sub,
      ],
    );

    const meetingId = insertRes.rows[0].id;

    // Resolve invited employees
    const inviteSet = new Set<number>(dto.participantIds || []);
    if (accessType === 'department' && dto.department) {
      const deptRes = await this.db.query<{ id: number }>(
        `SELECT id FROM employees WHERE department = $1`,
        [dto.department.trim()],
      );
      for (const r of deptRes.rows) inviteSet.add(r.id);
    } else if (accessType === 'company') {
      const allRes = await this.db.query<{ id: number }>(`SELECT id FROM employees`);
      for (const r of allRes.rows) inviteSet.add(r.id);
    }
    inviteSet.add(actor.sub);

    for (const empId of inviteSet) {
      const isMod = empId === actor.sub;
      await this.db.query(
        `INSERT INTO meeting_participants (meeting_id, employee_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (meeting_id, employee_id) DO NOTHING`,
        [meetingId, empId, isMod ? 'moderator' : 'participant'],
      );
      if (empId !== actor.sub) {
        await this.db.query(
          `INSERT INTO meeting_invitations (meeting_id, employee_id, invited_by, status, notified_at)
           VALUES ($1, $2, $3, 'pending', NOW())
           ON CONFLICT (meeting_id, employee_id) DO NOTHING`,
          [meetingId, empId, actor.sub],
        );
      }
    }

    await this.db.query(
      `INSERT INTO meeting_events (meeting_id, employee_id, event_type, metadata)
       VALUES ($1, $2, 'meeting_created', $3::jsonb)`,
      [
        meetingId,
        actor.sub,
        JSON.stringify({ meetingType, accessType, invitedCount: inviteSet.size }),
      ],
    );

    // Send internal notifications to invited employees
    const recipientIds = Array.from(inviteSet).filter((id) => id !== actor.sub);
    if (settings.autoNotifyInvites && recipientIds.length > 0) {
      await this.notifications
        .dispatch({
          recipientIds,
          actorId: actor.sub,
          type: isInstant ? 'meeting_started' : 'meeting_invited',
          category: 'system',
          priority: isInstant ? 'high' : 'normal',
          title: isInstant ? `اجتماع فوري: ${dto.title.trim()}` : `دعوة لاجتماع: ${dto.title.trim()}`,
          message: isInstant
            ? 'بدأ اجتماع داخلي فوري الآن، يمكنك الانضمام مباشرة من مركز الاجتماعات.'
            : `تمت دعوتك لحضور اجتماع "${dto.title.trim()}".`,
          actionUrl: `/meetings?tab=live&room=${encodeURIComponent(roomId)}`,
          entityType: 'meeting',
          entityId: meetingId,
        })
        .catch(() => 0);
    }

    return this.getMeetingByRoom(actor, roomId);
  }

  private async assertCanAccessMeeting(actor: TokenPayload, meeting: {
    id: number;
    created_by: number | null;
    access_type: string;
    department: string | null;
  }) {
    if (actor.roleKey === 'gm' || actor.roleKey === 'hr' || meeting.created_by === actor.sub) {
      return;
    }
    if (meeting.access_type === 'company') {
      return;
    }
    const emp = await this.getEmployeeById(actor.sub);
    if (meeting.access_type === 'department' && meeting.department === emp.department) {
      return;
    }
    const check = await this.db.query<{ id: number }>(
      `SELECT id FROM meeting_participants WHERE meeting_id = $1 AND employee_id = $2 LIMIT 1`,
      [meeting.id, actor.sub],
    );
    if (!check.rows[0]) {
      throw new ForbiddenException('ليس لديك صلاحية دخول هذا الاجتماع');
    }
  }

  async getMeetingByRoom(actor: TokenPayload, roomId: string) {
    const res = await this.db.query<{
      id: number;
      room_id: string;
      title: string;
      description: string | null;
      meeting_type: string;
      recurrence_rule: string;
      status: string;
      scheduled_at: Date | null;
      started_at: Date | null;
      ended_at: Date | null;
      duration_minutes: number;
      department: string | null;
      access_type: string;
      allow_recording: boolean;
      created_by: number | null;
      creator_name: string | null;
      created_at: Date;
    }>(
      `SELECT m.*, e.full_name AS creator_name
       FROM meetings m
       LEFT JOIN employees e ON e.id = m.created_by
       WHERE m.room_id = $1
       LIMIT 1`,
      [roomId],
    );

    const meeting = res.rows[0];
    if (!meeting) {
      throw new NotFoundException('الاجتماع غير موجود');
    }

    await this.assertCanAccessMeeting(actor, meeting);

    const participantsRes = await this.db.query<{
      employee_id: number;
      full_name: string;
      department: string;
      role_key: string;
      avatar_url: string | null;
      participant_role: string;
      is_currently_in_room: boolean | null;
    }>(
      `SELECT mp.employee_id, e.full_name, e.department, e.role_key, e.avatar_url,
              mp.role AS participant_role, ma.is_currently_in_room
       FROM meeting_participants mp
       JOIN employees e ON e.id = mp.employee_id
       LEFT JOIN meeting_attendance ma ON ma.meeting_id = mp.meeting_id AND ma.employee_id = mp.employee_id
       WHERE mp.meeting_id = $1
       ORDER BY mp.role DESC, e.full_name ASC`,
      [meeting.id],
    );

    return {
      id: meeting.id,
      roomId: meeting.room_id,
      title: meeting.title,
      description: meeting.description,
      meetingType: meeting.meeting_type,
      recurrenceRule: meeting.recurrence_rule,
      status: meeting.status,
      scheduledAt: meeting.scheduled_at ? meeting.scheduled_at.toISOString() : null,
      startedAt: meeting.started_at ? meeting.started_at.toISOString() : null,
      endedAt: meeting.ended_at ? meeting.ended_at.toISOString() : null,
      durationMinutes: meeting.duration_minutes,
      department: meeting.department,
      accessType: meeting.access_type,
      allowRecording: meeting.allow_recording,
      createdBy: meeting.created_by,
      creatorName: meeting.creator_name,
      createdAt: meeting.created_at.toISOString(),
      participants: participantsRes.rows.map((p) => ({
        employeeId: p.employee_id,
        fullName: p.full_name,
        department: p.department,
        roleKey: p.role_key,
        avatarUrl: p.avatar_url,
        role: p.participant_role,
        inRoom: Boolean(p.is_currently_in_room),
      })),
    };
  }

  async joinMeeting(actor: TokenPayload, meetingId: number) {
    const meetingRes = await this.db.query<{
      id: number;
      room_id: string;
      title: string;
      status: string;
      created_by: number | null;
      access_type: string;
      department: string | null;
      allow_recording: boolean;
    }>(`SELECT * FROM meetings WHERE id = $1 LIMIT 1`, [meetingId]);

    const meeting = meetingRes.rows[0];
    if (!meeting) throw new NotFoundException('الاجتماع غير موجود');
    if (meeting.status === 'ended' || meeting.status === 'cancelled') {
      throw new BadRequestException('هذا الاجتماع منتهي بالفعل');
    }

    await this.assertCanAccessMeeting(actor, meeting);
    const emp = await this.getEmployeeById(actor.sub);
    const settings = await this.getSettings();
    const isModerator =
      meeting.created_by === actor.sub || this.isManager(actor.roleKey);

    if (meeting.status === 'scheduled') {
      await this.db.query(
        `UPDATE meetings SET status = 'live', started_at = COALESCE(started_at, NOW()), updated_at = NOW() WHERE id = $1`,
        [meeting.id],
      );
    }

    await this.db.query(
      `INSERT INTO meeting_participants (meeting_id, employee_id, role, joined_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (meeting_id, employee_id)
       DO UPDATE SET joined_at = COALESCE(meeting_participants.joined_at, NOW()), left_at = NULL`,
      [meeting.id, actor.sub, isModerator ? 'moderator' : 'participant'],
    );

    await this.db.query(
      `INSERT INTO meeting_attendance (
         meeting_id, employee_id, first_joined_at, last_joined_at, join_count, is_currently_in_room
       ) VALUES ($1, $2, NOW(), NOW(), 1, TRUE)
       ON CONFLICT (meeting_id, employee_id)
       DO UPDATE SET
         last_joined_at = NOW(),
         join_count = CASE
           WHEN meeting_attendance.is_currently_in_room = TRUE THEN meeting_attendance.join_count
           ELSE meeting_attendance.join_count + 1
         END,
         is_currently_in_room = TRUE`,
      [meeting.id, actor.sub],
    );

    await this.db.query(
      `UPDATE meeting_invitations
       SET status = 'accepted', responded_at = COALESCE(responded_at, NOW())
       WHERE meeting_id = $1 AND employee_id = $2`,
      [meeting.id, actor.sub],
    );

    await this.db.query(
      `INSERT INTO meeting_events (meeting_id, employee_id, event_type)
       VALUES ($1, $2, 'participant_joined')`,
      [meeting.id, actor.sub],
    );

    const jwtSecret =
      this.configService.get<string>('JITSI_APP_SECRET') ||
      'altayeb_jitsi_dev_secret_change_in_prod';

    const jwt = settings.requireJwt
      ? this.signJitsiJwt({
          appId: settings.jwtAppId,
          secret: jwtSecret,
          jitsiServerUrl: settings.jitsiServerUrl,
          roomId: meeting.room_id,
          user: {
            id: emp.id,
            name: emp.full_name,
            email: emp.email,
            avatar: emp.avatar_url,
            moderator: isModerator,
          },
        })
      : null;

    return {
      meetingId: meeting.id,
      roomId: meeting.room_id,
      jitsiServerUrl: settings.jitsiServerUrl,
      jwt,
      isModerator,
      allowRecording: meeting.allow_recording,
      displayName: emp.full_name,
      email: emp.email,
    };
  }

  async leaveMeeting(actor: TokenPayload, meetingId: number) {
    await this.db.query(
      `UPDATE meeting_attendance
       SET last_left_at = NOW(),
           total_duration_seconds = total_duration_seconds + GREATEST(0, EXTRACT(EPOCH FROM (NOW() - last_joined_at))::INTEGER),
           is_currently_in_room = FALSE
       WHERE meeting_id = $1 AND employee_id = $2 AND is_currently_in_room = TRUE`,
      [meetingId, actor.sub],
    );

    await this.db.query(
      `UPDATE meeting_participants SET left_at = NOW() WHERE meeting_id = $1 AND employee_id = $2`,
      [meetingId, actor.sub],
    );

    await this.db.query(
      `INSERT INTO meeting_events (meeting_id, employee_id, event_type)
       VALUES ($1, $2, 'participant_left')`,
      [meetingId, actor.sub],
    );

    return { ok: true };
  }

  async endMeeting(actor: TokenPayload, meetingId: number) {
    const res = await this.db.query<{ created_by: number | null }>(
      `SELECT created_by FROM meetings WHERE id = $1 LIMIT 1`,
      [meetingId],
    );
    if (!res.rows[0]) throw new NotFoundException('الاجتماع غير موجود');
    if (res.rows[0].created_by !== actor.sub && !this.isManager(actor.roleKey)) {
      throw new ForbiddenException('إنهاء الاجتماع للجميع متاح لمنشئ الاجتماع أو المدير فقط');
    }

    await this.db.query(
      `UPDATE meetings SET status = 'ended', ended_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [meetingId],
    );

    await this.db.query(
      `UPDATE meeting_attendance
       SET last_left_at = NOW(),
           total_duration_seconds = total_duration_seconds + GREATEST(0, EXTRACT(EPOCH FROM (NOW() - last_joined_at))::INTEGER),
           is_currently_in_room = FALSE
       WHERE meeting_id = $1 AND is_currently_in_room = TRUE`,
      [meetingId],
    );

    await this.db.query(
      `INSERT INTO meeting_events (meeting_id, employee_id, event_type)
       VALUES ($1, $2, 'meeting_ended')`,
      [meetingId, actor.sub],
    );

    return { ok: true };
  }

  async logEvent(
    actor: TokenPayload,
    meetingId: number,
    eventType: string,
    metadata?: Record<string, unknown>,
  ) {
    await this.db.query(
      `INSERT INTO meeting_events (meeting_id, employee_id, event_type, metadata)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [meetingId, actor.sub, eventType, JSON.stringify(metadata || {})],
    );
    return { ok: true };
  }

  async listNotes(meetingId: number) {
    const res = await this.db.query<{
      id: number;
      meeting_id: number;
      author_id: number | null;
      author_name: string | null;
      title: string;
      content: string;
      action_items: unknown;
      created_at: Date;
    }>(
      `SELECT n.*, e.full_name AS author_name
       FROM meeting_notes n
       LEFT JOIN employees e ON e.id = n.author_id
       WHERE n.meeting_id = $1
       ORDER BY n.created_at DESC`,
      [meetingId],
    );
    return res.rows.map((r) => ({
      id: r.id,
      meetingId: r.meeting_id,
      authorId: r.author_id,
      authorName: r.author_name,
      title: r.title,
      content: r.content,
      actionItems: Array.isArray(r.action_items) ? r.action_items : [],
      createdAt: r.created_at.toISOString(),
    }));
  }

  async addNote(
    actor: TokenPayload,
    meetingId: number,
    body: { title?: string; content: string; actionItems?: string[] },
  ) {
    if (!body.content || !body.content.trim()) {
      throw new BadRequestException('محتوى المحضر مطلوب');
    }
    await this.db.query(
      `INSERT INTO meeting_notes (meeting_id, author_id, title, content, action_items)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        meetingId,
        actor.sub,
        body.title?.trim() || 'محضر الاجتماع',
        body.content.trim(),
        JSON.stringify(body.actionItems || []),
      ],
    );
    return this.listNotes(meetingId);
  }

  async startRecording(actor: TokenPayload, meetingId: number) {
    const mRes = await this.db.query<{
      id: number;
      title: string;
      department: string | null;
      allow_recording: boolean;
      created_by: number | null;
    }>(`SELECT id, title, department, allow_recording, created_by FROM meetings WHERE id = $1`, [meetingId]);
    const meeting = mRes.rows[0];
    if (!meeting) throw new NotFoundException('الاجتماع غير موجود');
    if (!meeting.allow_recording) {
      throw new ForbiddenException('التسجيل غير مسموح لهذا الاجتماع');
    }
    if (meeting.created_by !== actor.sub && !this.isManager(actor.roleKey)) {
      throw new ForbiddenException('بدء التسجيل متاح للمدير أو منشئ الاجتماع فقط');
    }

    const recRes = await this.db.query<{ id: number }>(
      `INSERT INTO meeting_recordings (meeting_id, title, status, department, started_by)
       VALUES ($1, $2, 'recording', $3, $4)
       RETURNING id`,
      [meeting.id, meeting.title, meeting.department, actor.sub],
    );

    await this.logEvent(actor, meeting.id, 'recording_started', {
      recordingId: recRes.rows[0].id,
    });

    await this.audit.log({
      actor,
      category: 'permissions',
      action: 'start_meeting_recording',
      entityType: 'meeting_recording',
      entityId: recRes.rows[0].id,
      entityLabel: meeting.title,
      summary: `بدء تسجيل اجتماع: ${meeting.title}`,
    });

    return { recordingId: recRes.rows[0].id, status: 'recording' };
  }

  async stopRecording(
    actor: TokenPayload,
    meetingId: number,
    body?: { recordingId?: number; fileUrl?: string; durationSeconds?: number; fileSizeBytes?: number },
  ) {
    const status = body?.fileUrl ? 'completed' : 'uploading';
    await this.db.query(
      `UPDATE meeting_recordings
       SET status = $1,
           file_url = COALESCE($2, file_url),
           duration_seconds = COALESCE($3, GREATEST(1, EXTRACT(EPOCH FROM (NOW() - started_at))::INTEGER)),
           file_size_bytes = COALESCE($4, file_size_bytes),
           ended_at = NOW()
       WHERE meeting_id = $5
         AND ($6::INTEGER IS NULL OR id = $6)
         AND status = 'recording'`,
      [
        status,
        body?.fileUrl ?? null,
        body?.durationSeconds ?? null,
        body?.fileSizeBytes ?? null,
        meetingId,
        body?.recordingId ?? null,
      ],
    );

    await this.logEvent(actor, meetingId, 'recording_stopped', {
      recordingId: body?.recordingId ?? null,
    });

    return { ok: true, status };
  }

  async uploadRecordingFile(
    actor: TokenPayload,
    meetingId: number,
    file: UploadedFilePayload,
    recordingId?: number,
  ) {
    const mRes = await this.db.query<{ id: number; title: string; department: string | null }>(
      `SELECT id, title, department FROM meetings WHERE id = $1`,
      [meetingId],
    );
    const meeting = mRes.rows[0];
    if (!meeting) throw new NotFoundException('الاجتماع غير موجود');

    const asset = await this.cloudinary.uploadImage(file, 'altayeb-meetings-recordings');

    const fileSize = asset.bytes ?? file.buffer?.length ?? 0;

    if (recordingId) {
      await this.db.query(
        `UPDATE meeting_recordings
         SET file_url = $1, public_id = $2, file_size_bytes = $3, status = 'completed', ended_at = COALESCE(ended_at, NOW())
         WHERE id = $4 AND meeting_id = $5`,
        [asset.url, asset.public_id, fileSize, recordingId, meetingId],
      );
    } else {
      await this.db.query(
        `INSERT INTO meeting_recordings (
           meeting_id, title, file_url, public_id, file_size_bytes, status, department, started_by, ended_at
         ) VALUES ($1, $2, $3, $4, $5, 'completed', $6, $7, NOW())`,
        [meeting.id, meeting.title, asset.url, asset.public_id, fileSize, meeting.department, actor.sub],
      );
    }

    return { url: asset.url, publicId: asset.public_id };
  }

  async listRecordings(
    actor: TokenPayload,
    filters: { search?: string; department?: string; from?: string; to?: string },
  ) {
    const emp = await this.getEmployeeById(actor.sub);
    const canViewAll = actor.roleKey === 'gm' || actor.roleKey === 'hr';

    const params: unknown[] = [];
    const where: string[] = [];

    if (!canViewAll) {
      params.push(actor.sub);
      const subIdx = params.length;
      params.push(emp.department);
      const deptIdx = params.length;
      where.push(
        `(m.created_by = $${subIdx}
          OR m.department = $${deptIdx}
          OR EXISTS (SELECT 1 FROM meeting_participants mp WHERE mp.meeting_id = m.id AND mp.employee_id = $${subIdx}))`,
      );
    }

    if (filters.department) {
      params.push(filters.department);
      where.push(`COALESCE(r.department, m.department) = $${params.length}`);
    }
    if (filters.search) {
      params.push(`%${filters.search.trim()}%`);
      where.push(
        `(r.title ILIKE $${params.length}
          OR m.title ILIKE $${params.length}
          OR EXISTS (
            SELECT 1 FROM meeting_participants mp
            JOIN employees e ON e.id = mp.employee_id
            WHERE mp.meeting_id = m.id AND e.full_name ILIKE $${params.length}
          ))`,
      );
    }
    if (filters.from) {
      params.push(filters.from);
      where.push(`r.started_at >= $${params.length}::timestamptz`);
    }
    if (filters.to) {
      params.push(filters.to);
      where.push(`r.started_at <= $${params.length}::timestamptz`);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.db.query<{
      id: number;
      meeting_id: number;
      room_id: string;
      title: string;
      file_url: string | null;
      file_size_bytes: string;
      duration_seconds: number;
      status: string;
      department: string | null;
      started_at: Date;
      ended_at: Date | null;
      started_by_name: string | null;
      participants: string[] | null;
    }>(
      `SELECT r.id, r.meeting_id, m.room_id, r.title, r.file_url, r.file_size_bytes,
              r.duration_seconds, r.status, COALESCE(r.department, m.department) AS department,
              r.started_at, r.ended_at, sb.full_name AS started_by_name,
              ARRAY(
                SELECT e.full_name
                FROM meeting_participants mp
                JOIN employees e ON e.id = mp.employee_id
                WHERE mp.meeting_id = m.id
                ORDER BY e.full_name
              ) AS participants
       FROM meeting_recordings r
       JOIN meetings m ON m.id = r.meeting_id
       LEFT JOIN employees sb ON sb.id = r.started_by
       ${whereClause}
       ORDER BY r.started_at DESC`,
      params,
    );

    return res.rows.map((r) => ({
      id: r.id,
      meetingId: r.meeting_id,
      roomId: r.room_id,
      title: r.title,
      fileUrl: r.file_url,
      fileSizeBytes: Number(r.file_size_bytes || 0),
      durationSeconds: r.duration_seconds || 0,
      status: r.status,
      department: r.department,
      startedAt: r.started_at.toISOString(),
      endedAt: r.ended_at ? r.ended_at.toISOString() : null,
      startedByName: r.started_by_name,
      participants: r.participants || [],
    }));
  }

  async deleteRecording(actor: TokenPayload, recordingId: number) {
    if (actor.roleKey !== 'gm' && actor.roleKey !== 'hr') {
      throw new ForbiddenException('حذف التسجيلات متاح للمدير العام أو الموارد البشرية فقط');
    }

    const res = await this.db.query<{ id: number; title: string }>(
      `DELETE FROM meeting_recordings WHERE id = $1 RETURNING id, title`,
      [recordingId],
    );
    if (!res.rows[0]) throw new NotFoundException('التسجيل غير موجود');

    await this.audit.log({
      actor,
      category: 'permissions',
      action: 'delete_meeting_recording',
      entityType: 'meeting_recording',
      entityId: recordingId,
      entityLabel: res.rows[0].title,
      summary: `حذف تسجيل اجتماع: ${res.rows[0].title}`,
    });

    return { ok: true };
  }

  async getAttendanceReport(actor: TokenPayload, meetingId?: number) {
    const canViewAll = actor.roleKey === 'gm' || actor.roleKey === 'hr' || actor.roleKey === 'sales_manager';
    const params: unknown[] = [];
    const where: string[] = [];

    if (!canViewAll) {
      params.push(actor.sub);
      where.push(`ma.employee_id = $${params.length}`);
    }
    if (meetingId) {
      params.push(meetingId);
      where.push(`ma.meeting_id = $${params.length}`);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const res = await this.db.query<{
      id: number;
      meeting_id: number;
      meeting_title: string;
      department: string | null;
      employee_id: number;
      employee_name: string;
      employee_department: string;
      first_joined_at: Date;
      last_left_at: Date | null;
      total_duration_seconds: number;
      join_count: number;
      is_currently_in_room: boolean;
      hr_approved: boolean;
    }>(
      `SELECT ma.id, ma.meeting_id, m.title AS meeting_title, m.department,
              ma.employee_id, e.full_name AS employee_name, e.department AS employee_department,
              ma.first_joined_at, ma.last_left_at, ma.total_duration_seconds,
              ma.join_count, ma.is_currently_in_room, ma.hr_approved
       FROM meeting_attendance ma
       JOIN meetings m ON m.id = ma.meeting_id
       JOIN employees e ON e.id = ma.employee_id
       ${whereClause}
       ORDER BY ma.first_joined_at DESC`,
      params,
    );

    return res.rows.map((r) => ({
      id: r.id,
      meetingId: r.meeting_id,
      meetingTitle: r.meeting_title,
      department: r.department,
      employeeId: r.employee_id,
      employeeName: r.employee_name,
      employeeDepartment: r.employee_department,
      firstJoinedAt: r.first_joined_at.toISOString(),
      lastLeftAt: r.last_left_at ? r.last_left_at.toISOString() : null,
      totalDurationSeconds: r.total_duration_seconds,
      joinCount: r.join_count,
      isCurrentlyInRoom: r.is_currently_in_room,
      hrApproved: r.hr_approved,
    }));
  }

  async approveAttendance(actor: TokenPayload, attendanceId: number, approved: boolean) {
    if (actor.roleKey !== 'gm' && actor.roleKey !== 'hr') {
      throw new ForbiddenException('اعتماد الحضور متاح للموارد البشرية أو المدير العام فقط');
    }
    await this.db.query(
      `UPDATE meeting_attendance
       SET hr_approved = $1, hr_approved_by = $2, hr_approved_at = NOW()
       WHERE id = $3`,
      [approved, actor.sub, attendanceId],
    );
    return { ok: true, approved };
  }
}
