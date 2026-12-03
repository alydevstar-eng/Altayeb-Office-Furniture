import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import * as net from 'net';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { EventEmitter } from 'events';
import * as QRCode from 'qrcode';
import type { TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface WhatsAppSessionRow {
  id: number;
  employee_id: number;
  employee_name?: string;
  role_key?: string;
  session_name: string;
  phone_number: string | null;
  status: string;
  qr_code_data_url: string | null;
  chatwoot_inbox_id: number | null;
  chatwoot_agent_id: number | null;
  last_connected_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface WhatsAppMessageRow {
  id: number;
  employee_id: number;
  session_name: string;
  waha_message_id: string | null;
  chat_id: string;
  remote_phone: string;
  remote_name: string | null;
  customer_id: number | null;
  customer_name?: string | null;
  direction: 'inbound' | 'outbound';
  message_type: string;
  body: string | null;
  media_url: string | null;
  status: string;
  chatwoot_conversation_id: number | null;
  chatwoot_message_id: number | null;
  sent_at: string;
  created_at: string;
}

@Injectable()
export class WhatsAppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsAppService.name);
  public readonly events = new EventEmitter();
  private readonly activeCatchups = new Set<string>();
  private catchupTimer: NodeJS.Timeout | null = null;
  private outboxTimer: NodeJS.Timeout | null = null;
  private initialBootTimers: NodeJS.Timeout[] = [];

  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    // Run automatic catch-up on startup (8s, 35s, 75s in case Docker/WAHA is still booting)
    for (const delayMs of [8000, 35000, 75000]) {
      this.initialBootTimers.push(
        setTimeout(() => {
          void this.catchUpAllActiveSessions();
        }, delayMs),
      );
    }
    // 5-minute periodic reconciliation
    this.catchupTimer = setInterval(() => {
      void this.catchUpAllActiveSessions();
    }, 5 * 60 * 1000);
    // 15-second outbox processor for Chatwoot retries
    this.outboxTimer = setInterval(() => {
      void this.processOutbox();
    }, 15 * 1000);
  }

  onModuleDestroy() {
    for (const t of this.initialBootTimers) clearTimeout(t);
    this.initialBootTimers = [];
    if (this.catchupTimer) clearInterval(this.catchupTimer);
    if (this.outboxTimer) clearInterval(this.outboxTimer);
  }

  private get wahaUrl(): string {
    return (process.env.WAHA_API_URL || 'http://127.0.0.1:3005').replace(/\/+$/, '');
  }

  private get wahaApiKey(): string {
    return process.env.WAHA_API_KEY || 'altayeb_waha_secret';
  }

  private get chatwootUrl(): string {
    return (process.env.CHATWOOT_API_URL || 'http://127.0.0.1:3006').replace(/\/+$/, '');
  }

  private get chatwootToken(): string {
    return process.env.CHATWOOT_API_TOKEN || '';
  }

  private get chatwootAccountId(): string {
    return process.env.CHATWOOT_ACCOUNT_ID || '1';
  }

  private get chatwootDefaultInboxId(): number | null {
    const raw = process.env.CHATWOOT_DEFAULT_INBOX_ID;
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private get redisUrl(): string {
    return process.env.REDIS_URL || 'redis://127.0.0.1:6379';
  }

  private isManager(roleKey: string): boolean {
    return roleKey === 'gm' || roleKey === 'sales_manager';
  }

  private buildSessionName(employeeId: number): string {
    return `emp_${employeeId}`;
  }

  private normalizePhone(raw: string): string {
    const digits = String(raw || '')
      .replace(/:\d+(?=@|$)/g, '')
      .replace(/@c\.us$|@s\.whatsapp\.net$|@lid$/i, '')
      .replace(/[^\d]/g, '');
    if (!digits) return '';
    // Normalize Egyptian local 01xxxxxxxxx -> 201xxxxxxxxx
    if (digits.startsWith('01') && digits.length === 11) {
      return `2${digits}`;
    }
    return digits;
  }

  private extractWahaMessageId(rawId: unknown): string | null {
    if (!rawId) return null;
    if (typeof rawId === 'string') return rawId.trim() || null;
    if (typeof rawId === 'object') {
      const obj = rawId as Record<string, unknown>;
      if (typeof obj._serialized === 'string' && obj._serialized.trim()) {
        return obj._serialized.trim();
      }
      if (typeof obj.id === 'string' && obj.id.trim()) {
        return obj.id.trim();
      }
    }
    return null;
  }

  private toProxyMediaUrl(rawUrl: string | null): string | null {
    if (!rawUrl) return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('/api/whatsapp/media-proxy')) return trimmed;
    if (
      trimmed.includes('/api/files/') ||
      trimmed.startsWith(this.wahaUrl)
    ) {
      return `/api/whatsapp/media-proxy?url=${encodeURIComponent(trimmed)}`;
    }
    return trimmed;
  }

  async proxyWahaMedia(
    rawUrl: string,
  ): Promise<{ buffer: Buffer; contentType: string }> {
    const clean = String(rawUrl || '').trim();
    if (!clean) {
      throw new BadRequestException('url is required');
    }
    let targetUrl = clean;
    if (clean.startsWith('/')) {
      targetUrl = `${this.wahaUrl}${clean}`;
    } else if (clean.includes('/api/files/')) {
      const idx = clean.indexOf('/api/files/');
      targetUrl = `${this.wahaUrl}${clean.slice(idx)}`;
    }
    const res = await fetch(targetUrl, {
      headers: { 'X-Api-Key': this.wahaApiKey },
    });
    if (!res.ok) {
      throw new BadRequestException(`WAHA media fetch failed (${res.status})`);
    }
    const contentType =
      res.headers.get('content-type') || 'application/octet-stream';
    const buffer = Buffer.from(await res.arrayBuffer());
    return { buffer, contentType };
  }

  private async resolveLidToPhone(
    sessionName: string,
    lidOrDigits: string,
  ): Promise<{ pn: string | null; phone: string | null }> {
    const lidDigits = String(lidOrDigits || '')
      .replace(/:\d+(?=@|$)/g, '')
      .replace(/@lid$/i, '')
      .replace(/[^\d]/g, '');
    if (!lidDigits) return { pn: null, phone: null };
    const lidRes = await this.wahaFetch<{ lid?: string; pn?: string | null }>(
      `/api/${encodeURIComponent(sessionName)}/lids/${encodeURIComponent(lidDigits)}`,
    );
    const pn = lidRes.ok ? lidRes.data?.pn ?? null : null;
    if (!pn) return { pn: null, phone: null };
    return {
      pn: pn.includes('@') ? pn : `${this.normalizePhone(pn)}@c.us`,
      phone: this.normalizePhone(pn),
    };
  }

  private toWahaChatId(phoneOrChatId: string): string {
    const trimmed = String(phoneOrChatId || '').trim();
    if (!trimmed) {
      throw new BadRequestException('رقم الهاتف مطلوب');
    }
    if (trimmed.includes('@')) return trimmed;
    const normalized = this.normalizePhone(trimmed);
    if (normalized.length < 8) {
      throw new BadRequestException('رقم الهاتف غير صالح');
    }
    return `${normalized}@c.us`;
  }

  // =========================================================================
  // Lightweight zero-dependency Redis TCP RESP client
  // =========================================================================

  private encodeRespCommand(args: string[]): string {
    let out = `*${args.length}\r\n`;
    for (const arg of args) {
      const str = String(arg);
      out += `$${Buffer.byteLength(str, 'utf8')}\r\n${str}\r\n`;
    }
    return out;
  }

  private async runRedisCommand(args: string[]): Promise<string | null> {
    let parsed: URL;
    try {
      parsed = new URL(this.redisUrl);
    } catch {
      return null;
    }
    const host = parsed.hostname || '127.0.0.1';
    const port = Number(parsed.port || 6379);
    const password = parsed.password ? decodeURIComponent(parsed.password) : '';

    return new Promise((resolve) => {
      const socket = net.createConnection({ host, port });
      let buffer = '';
      let settled = false;

      const finish = (val: string | null) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(val);
      };

      socket.setTimeout(1500, () => finish(null));
      socket.on('error', () => finish(null));

      socket.on('connect', () => {
        let payload = '';
        if (password) {
          payload += this.encodeRespCommand(['AUTH', password]);
        }
        payload += this.encodeRespCommand(args);
        socket.write(payload);
      });

      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n');
        // If AUTH was sent, skip first +OK line
        const startIdx = password ? 1 : 0;
        if (lines.length <= startIdx + 1) return;

        const firstLine = lines[startIdx];
        if (!firstLine) return;
        if (firstLine.startsWith('+') || firstLine.startsWith(':')) {
          return finish(firstLine.slice(1));
        }
        if (firstLine.startsWith('$-1')) {
          return finish(null);
        }
        if (firstLine.startsWith('$')) {
          const expectedLen = Number(firstLine.slice(1));
          const body = lines[startIdx + 1] ?? '';
          if (Buffer.byteLength(body, 'utf8') >= expectedLen) {
            return finish(body);
          }
        }
        if (firstLine.startsWith('-')) {
          return finish(null);
        }
      });
    });
  }

  async pingRedis(): Promise<boolean> {
    const res = await this.runRedisCommand(['PING']);
    return res === 'PONG';
  }

  async redisSetEx(key: string, ttlSeconds: number, value: string): Promise<void> {
    await this.runRedisCommand(['SETEX', key, String(ttlSeconds), value]);
  }

  async redisGet(key: string): Promise<string | null> {
    return this.runRedisCommand(['GET', key]);
  }

  // =========================================================================
  // WAHA HTTP Client
  // =========================================================================

  private async wahaFetch<T = unknown>(
    path: string,
    init: RequestInit = {},
  ): Promise<{ ok: boolean; status: number; data: T | null; rawText?: string }> {
    const headers: Record<string, string> = {
      'X-Api-Key': this.wahaApiKey,
      ...(init.headers as Record<string, string> | undefined),
    };
    if (init.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${this.wahaUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const text = await res.text();
      let data: T | null = null;
      try {
        data = text ? (JSON.parse(text) as T) : null;
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data, rawText: text };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        rawText: err instanceof Error ? err.message : 'Network error',
      };
    }
  }

  private async fetchWahaQrDataUrl(sessionName: string): Promise<string | null> {
    const cached = await this.redisGet(`wa:qr:${sessionName}`);
    if (cached) return cached;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(
        `${this.wahaUrl}/api/${encodeURIComponent(sessionName)}/auth/qr?format=image`,
        {
          headers: { 'X-Api-Key': this.wahaApiKey },
          signal: controller.signal,
        },
      );
      clearTimeout(timeout);
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || 'image/png';
      const buf = Buffer.from(await res.arrayBuffer());
      const dataUrl = `data:${contentType};base64,${buf.toString('base64')}`;
      await this.redisSetEx(`wa:qr:${sessionName}`, 30, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  }

  // =========================================================================
  // Chatwoot HTTP Client
  // =========================================================================

  private async chatwootFetch<T = unknown>(
    path: string,
    init: RequestInit = {},
  ): Promise<{ ok: boolean; status: number; data: T | null }> {
    if (!this.chatwootToken) {
      return { ok: false, status: 0, data: null };
    }
    const headers: Record<string, string> = {
      api_access_token: this.chatwootToken,
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`${this.chatwootUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const data = res.ok ? ((await res.json()) as T) : null;
      return { ok: res.ok, status: res.status, data };
    } catch {
      return { ok: false, status: 0, data: null };
    }
  }

  // =========================================================================
  // Health & Infrastructure Status
  // =========================================================================

  async getHealthStatus() {
    const [redisOk, wahaRes, chatwootRes] = await Promise.all([
      this.pingRedis(),
      this.wahaFetch('/api/sessions'),
      this.chatwootToken
        ? this.chatwootFetch(`/api/v1/accounts/${this.chatwootAccountId}/inboxes`)
        : Promise.resolve({ ok: false, status: 0, data: null }),
    ]);

    return {
      redis: {
        connected: redisOk,
        url: this.redisUrl,
      },
      waha: {
        connected: wahaRes.ok,
        url: this.wahaUrl,
        status: wahaRes.status,
      },
      chatwoot: {
        connected: chatwootRes.ok,
        configured: Boolean(this.chatwootToken),
        url: this.chatwootUrl,
        accountId: this.chatwootAccountId,
      },
    };
  }

  // =========================================================================
  // Session Lifecycle (Per-Employee)
  // =========================================================================

  private async ensureSessionRow(employeeId: number): Promise<WhatsAppSessionRow> {
    const sessionName = this.buildSessionName(employeeId);
    const existing = await this.db.query<WhatsAppSessionRow>(
      `SELECT s.*, e.full_name AS employee_name, e.role_key AS role_key
       FROM employee_whatsapp_sessions s
       JOIN employees e ON e.id = s.employee_id
       WHERE s.employee_id = $1`,
      [employeeId],
    );
    if (existing.rows.length > 0) return existing.rows[0];

    await this.db.query(
      `INSERT INTO employee_whatsapp_sessions (employee_id, session_name, status, chatwoot_inbox_id)
       VALUES ($1, $2, 'disconnected', $3)
       ON CONFLICT (employee_id) DO NOTHING`,
      [employeeId, sessionName, this.chatwootDefaultInboxId],
    );

    const created = await this.db.query<WhatsAppSessionRow>(
      `SELECT s.*, e.full_name AS employee_name, e.role_key AS role_key
       FROM employee_whatsapp_sessions s
       JOIN employees e ON e.id = s.employee_id
       WHERE s.employee_id = $1`,
      [employeeId],
    );
    return created.rows[0];
  }

  private mapWahaStatus(wahaStatus?: string): string {
    const s = String(wahaStatus || '').toUpperCase();
    if (s === 'WORKING') return 'connected';
    if (s === 'SCAN_QR_CODE') return 'scan_qr';
    if (s === 'STARTING') return 'starting';
    if (s === 'FAILED') return 'failed';
    return 'disconnected';
  }

  async getSessionStatus(
    user: TokenPayload,
    targetEmployeeId?: number,
  ): Promise<WhatsAppSessionRow> {
    const empId = targetEmployeeId ?? user.sub;
    if (empId !== user.sub && !this.isManager(user.roleKey)) {
      throw new ForbiddenException('غير مسموح بعرض جلسة موظف آخر');
    }

    const row = await this.ensureSessionRow(empId);
    const wahaRes = await this.wahaFetch<{
      status?: string;
      me?: { id?: string; pushName?: string };
    }>(`/api/sessions/${encodeURIComponent(row.session_name)}`);

    if (wahaRes.ok && wahaRes.data) {
      const mappedStatus = this.mapWahaStatus(wahaRes.data.status);
      const phone = wahaRes.data.me?.id
        ? this.normalizePhone(wahaRes.data.me.id)
        : row.phone_number;
      let qrDataUrl: string | null = null;
      if (mappedStatus === 'scan_qr') {
        qrDataUrl = await this.fetchWahaQrDataUrl(row.session_name);
      }

      await this.db.query(
        `UPDATE employee_whatsapp_sessions
         SET status = $1,
             phone_number = COALESCE($2, phone_number),
             qr_code_data_url = $3,
             last_connected_at = CASE WHEN $1 = 'connected' THEN NOW() ELSE last_connected_at END,
             last_error = NULL,
             updated_at = NOW()
         WHERE employee_id = $4`,
        [mappedStatus, phone, qrDataUrl, empId],
      );
      await this.redisSetEx(`wa:status:${row.session_name}`, 60, mappedStatus);
    }

    return this.ensureSessionRow(empId);
  }

  async startEmployeeSession(
    user: TokenPayload,
    targetEmployeeId?: number,
  ): Promise<WhatsAppSessionRow> {
    const empId = targetEmployeeId ?? user.sub;
    if (empId !== user.sub && !this.isManager(user.roleKey)) {
      throw new ForbiddenException('غير مسموح بتشغيل جلسة موظف آخر');
    }

    const row = await this.ensureSessionRow(empId);
    const backendPublic = (
      process.env.PUBLIC_BACKEND_URL || 'http://host.docker.internal:3001'
    ).replace(/\/+$/, '');

    const payload = {
      name: row.session_name,
      start: true,
      config: {
        webhooks: [
          {
            url: `${backendPublic}/api/whatsapp/webhook/waha`,
            events: [
              'session.status',
              'message.any',
              'call.received',
              'call.accepted',
              'call.rejected',
            ],
          },
        ],
      },
    };

    // Create or update session in WAHA, then start it
    let res = await this.wahaFetch<{ status?: string }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (!res.ok && (res.status === 409 || res.status === 422)) {
      res = await this.wahaFetch<{ status?: string }>(
        `/api/sessions/${encodeURIComponent(row.session_name)}/start`,
        { method: 'POST' },
      );
    }

    if (!res.ok) {
      const errMsg = `تعذر الاتصال بخادم WAHA (${res.status || 'غير متصل'}). تأكد من تشغيل حاويات Docker.`;
      await this.db.query(
        `UPDATE employee_whatsapp_sessions
         SET status = 'failed', last_error = $1, updated_at = NOW()
         WHERE employee_id = $2`,
        [errMsg, empId],
      );
      return this.ensureSessionRow(empId);
    }

    const mapped = this.mapWahaStatus(res.data?.status) || 'starting';
    const qrDataUrl =
      mapped === 'scan_qr' ? await this.fetchWahaQrDataUrl(row.session_name) : null;

    await this.db.query(
      `UPDATE employee_whatsapp_sessions
       SET status = $1, qr_code_data_url = $2, last_error = NULL, updated_at = NOW()
       WHERE employee_id = $3`,
      [mapped, qrDataUrl, empId],
    );

    return this.getSessionStatus(user, empId);
  }

  async logoutSession(
    user: TokenPayload,
    targetEmployeeId?: number,
    targetSessionName?: string,
  ): Promise<WhatsAppSessionRow | { ok: true; sessionName: string }> {
    if (user.roleKey !== 'gm') {
      throw new ForbiddenException(
        'فقط المدير العام يمكنه فصل أو إلغاء جلسة الواتساب من صفحة واتساب الموظفين',
      );
    }

    if (targetSessionName && !targetEmployeeId) {
      const cleanName = targetSessionName.trim();
      await this.wahaFetch(
        `/api/sessions/${encodeURIComponent(cleanName)}/logout`,
        { method: 'POST' },
      );
      await this.wahaFetch(
        `/api/sessions/${encodeURIComponent(cleanName)}/stop`,
        { method: 'POST' },
      );
      await this.wahaFetch(
        `/api/sessions/${encodeURIComponent(cleanName)}`,
        { method: 'DELETE' },
      );
      await this.db.query(
        `UPDATE employee_whatsapp_sessions
         SET status = 'disconnected',
             qr_code_data_url = NULL,
             phone_number = NULL,
             updated_at = NOW()
         WHERE session_name = $1`,
        [cleanName],
      );
      return { ok: true, sessionName: cleanName };
    }

    const empId = targetEmployeeId ?? user.sub;
    const row = await this.ensureSessionRow(empId);
    await this.wahaFetch(
      `/api/sessions/${encodeURIComponent(row.session_name)}/logout`,
      { method: 'POST' },
    );
    await this.wahaFetch(
      `/api/sessions/${encodeURIComponent(row.session_name)}/stop`,
      { method: 'POST' },
    );
    await this.wahaFetch(
      `/api/sessions/${encodeURIComponent(row.session_name)}`,
      { method: 'DELETE' },
    );

    await this.db.query(
      `UPDATE employee_whatsapp_sessions
       SET status = 'disconnected',
           qr_code_data_url = NULL,
           phone_number = NULL,
           updated_at = NOW()
       WHERE employee_id = $1`,
      [empId],
    );

    return this.ensureSessionRow(empId);
  }

  async updateSessionConfig(
    user: TokenPayload,
    dto: {
      employeeId?: number;
      chatwootInboxId?: number | null;
      chatwootAgentId?: number | null;
    },
  ): Promise<WhatsAppSessionRow> {
    const empId = dto.employeeId ?? user.sub;
    if (empId !== user.sub && !this.isManager(user.roleKey)) {
      throw new ForbiddenException('غير مسموح بتعديل إعدادات موظف آخر');
    }
    await this.ensureSessionRow(empId);

    await this.db.query(
      `UPDATE employee_whatsapp_sessions
       SET chatwoot_inbox_id = $1,
           chatwoot_agent_id = $2,
           updated_at = NOW()
       WHERE employee_id = $3`,
      [
        dto.chatwootInboxId ?? null,
        dto.chatwootAgentId ?? null,
        empId,
      ],
    );

    return this.ensureSessionRow(empId);
  }

  async listAllSessions(user: TokenPayload): Promise<WhatsAppSessionRow[]> {
    if (!this.isManager(user.roleKey)) {
      const own = await this.getSessionStatus(user, user.sub);
      return [own];
    }

    const res = await this.db.query<WhatsAppSessionRow>(
      `SELECT
         COALESCE(s.id, 0) AS id,
         e.id AS employee_id,
         e.full_name AS employee_name,
         e.role_key AS role_key,
         COALESCE(s.session_name, 'emp_' || e.id::text) AS session_name,
         s.phone_number,
         COALESCE(s.status, 'disconnected') AS status,
         s.qr_code_data_url,
         s.chatwoot_inbox_id,
         s.chatwoot_agent_id,
         s.last_connected_at,
         s.last_error,
         COALESCE(s.created_at, e.created_at) AS created_at,
         COALESCE(s.updated_at, e.created_at) AS updated_at
       FROM employees e
       LEFT JOIN employee_whatsapp_sessions s ON s.employee_id = e.id
       ORDER BY
         CASE WHEN COALESCE(s.status, 'disconnected') = 'connected' THEN 0 ELSE 1 END,
         e.full_name ASC`,
    );

    // Merge live WAHA statuses so manager always sees real-time status & phone
    const wahaLive = await this.wahaFetch<
      Array<{
        name: string;
        status?: string;
        me?: { id?: string };
      }>
    >('/api/sessions?all=true');

    if (wahaLive.ok && Array.isArray(wahaLive.data)) {
      const byName = new Map(wahaLive.data.map((w) => [w.name, w]));
      for (const row of res.rows) {
        const live = byName.get(row.session_name);
        if (live) {
          row.status = this.mapWahaStatus(live.status);
          if (live.me?.id) {
            row.phone_number = this.normalizePhone(live.me.id);
          }
        }
      }
    }

    return res.rows;
  }

  async listWahaLiveSessions(user: TokenPayload) {
    if (!this.isManager(user.roleKey)) {
      throw new ForbiddenException('غير مسموح بعرض جميع جلسات WAHA');
    }

    const wahaRes = await this.wahaFetch<
      Array<{
        name: string;
        status?: string;
        me?: { id?: string; pushName?: string };
      }>
    >('/api/sessions?all=true');

    const dbRes = await this.db.query<{
      employee_id: number;
      employee_name: string;
      session_name: string;
      phone_number: string | null;
      status: string;
    }>(
      `SELECT s.employee_id, e.full_name AS employee_name, s.session_name, s.phone_number, s.status
       FROM employee_whatsapp_sessions s
       JOIN employees e ON e.id = s.employee_id`,
    );

    const bySession = new Map(dbRes.rows.map((r) => [r.session_name, r]));
    const liveList = Array.isArray(wahaRes.data) ? wahaRes.data : [];

    return {
      wahaConnected: wahaRes.ok,
      sessions: liveList.map((w) => {
        const linked = bySession.get(w.name);
        return {
          session_name: w.name,
          status: this.mapWahaStatus(w.status),
          raw_status: w.status || 'STOPPED',
          phone_number: w.me?.id
            ? this.normalizePhone(w.me.id)
            : linked?.phone_number ?? null,
          push_name: w.me?.pushName ?? null,
          employee_id: linked?.employee_id ?? null,
          employee_name: linked?.employee_name ?? null,
        };
      }),
    };
  }

  async linkSessionToEmployee(
    user: TokenPayload,
    dto: { employeeId: number; sessionName: string },
  ): Promise<WhatsAppSessionRow> {
    if (user.roleKey !== 'gm') {
      throw new ForbiddenException(
        'فقط المدير العام يمكنه ربط الجلسات بالموظفين',
      );
    }
    const cleanSession = String(dto.sessionName || '').trim();
    if (!cleanSession) {
      throw new BadRequestException('اسم الجلسة مطلوب');
    }
    if (!dto.employeeId || !Number.isFinite(Number(dto.employeeId))) {
      throw new BadRequestException('يجب اختيار الموظف');
    }

    const empId = Number(dto.employeeId);
    // Clear any other employee previously bound to this session_name
    await this.db.query(
      `UPDATE employee_whatsapp_sessions
       SET session_name = 'emp_' || employee_id::text,
           status = 'disconnected',
           phone_number = NULL,
           qr_code_data_url = NULL,
           updated_at = NOW()
       WHERE session_name = $1 AND employee_id <> $2`,
      [cleanSession, empId],
    );

    await this.db.query(
      `INSERT INTO employee_whatsapp_sessions (employee_id, session_name, status, chatwoot_inbox_id)
       VALUES ($1, $2, 'disconnected', $3)
       ON CONFLICT (employee_id)
       DO UPDATE SET session_name = EXCLUDED.session_name, updated_at = NOW()`,
      [empId, cleanSession, this.chatwootDefaultInboxId],
    );

    return this.getSessionStatus(user, empId);
  }

  // =========================================================================
  // Customer Matching & Conversations
  // =========================================================================

  private async matchCustomerByPhone(
    normalizedPhone: string,
  ): Promise<{ id: number; name: string } | null> {
    if (!normalizedPhone || normalizedPhone.length < 7) return null;
    const suffix = normalizedPhone.slice(-9);
    const res = await this.db.query<{ id: number; name: string }>(
      `SELECT c.id, c.full_name AS name
       FROM customers c
       LEFT JOIN customer_phones cp ON cp.customer_id = c.id
       WHERE regexp_replace(COALESCE(c.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $1
          OR regexp_replace(COALESCE(cp.phone, ''), '[^0-9]', '', 'g') LIKE '%' || $1
       ORDER BY c.id ASC
       LIMIT 1`,
      [suffix],
    );
    return res.rows[0] ?? null;
  }

  async listConversations(
    user: TokenPayload,
    employeeId?: number,
    sessionName?: string,
  ) {
    const useSession = Boolean(sessionName && this.isManager(user.roleKey));
    const targetEmpId =
      employeeId && this.isManager(user.roleKey) ? employeeId : user.sub;

    const res = await this.db.query<{
      remote_phone: string;
      remote_name: string | null;
      customer_id: number | null;
      customer_name: string | null;
      customer_avatar_url: string | null;
      last_body: string | null;
      last_direction: string;
      last_sent_at: string;
      message_count: string;
      chatwoot_conversation_id: number | null;
      session_name: string;
    }>(
      `WITH ranked AS (
         SELECT
           m.*,
           ROW_NUMBER() OVER (PARTITION BY m.remote_phone ORDER BY m.sent_at DESC, m.id DESC) AS rn,
           COUNT(*) OVER (PARTITION BY m.remote_phone) AS msg_count,
           MAX(CASE WHEN m.direction = 'inbound' THEN m.remote_name ELSE NULL END)
             OVER (PARTITION BY m.remote_phone) AS inbound_remote_name
         FROM whatsapp_messages m
         WHERE ${useSession ? 'm.session_name = $1' : 'm.employee_id = $1'}
       )
       SELECT
         r.remote_phone,
         r.inbound_remote_name AS remote_name,
         r.customer_id,
         c.full_name AS customer_name,
         c.avatar_url AS customer_avatar_url,
         r.body AS last_body,
         r.direction AS last_direction,
         r.sent_at AS last_sent_at,
         r.msg_count::text AS message_count,
         r.chatwoot_conversation_id,
         r.session_name
       FROM ranked r
       LEFT JOIN customers c ON c.id = r.customer_id
       WHERE r.rn = 1
       ORDER BY r.sent_at DESC`,
      [useSession ? sessionName : targetEmpId],
    );

    // Attach cached or live WhatsApp profile pictures for sidebar avatars
    const enriched = await Promise.all(
      res.rows.map(async (row, idx) => {
        let whatsapp_avatar_url: string | null = null;
        try {
          const chatId = this.toWahaChatId(row.remote_phone);
          const cacheKey = `wa:pfp:${row.session_name}:${chatId}`;
          const cached = await this.redisGet(cacheKey);
          if (cached !== null) {
            whatsapp_avatar_url = cached || null;
          } else if (idx < 15) {
            const pfp = await this.wahaFetch<{ profilePictureURL?: string | null }>(
              `/api/contacts/profile-picture?contactId=${encodeURIComponent(
                chatId,
              )}&session=${encodeURIComponent(row.session_name)}`,
            );
            whatsapp_avatar_url = pfp.ok ? pfp.data?.profilePictureURL ?? null : null;
            await this.redisSetEx(cacheKey, 1800, whatsapp_avatar_url || '');
          }
        } catch {
          whatsapp_avatar_url = null;
        }
        return {
          ...row,
          whatsapp_avatar_url,
        };
      }),
    );

    return enriched;
  }

  async deleteConversation(
    user: TokenPayload,
    remotePhone: string,
    employeeId?: number,
    sessionName?: string,
  ) {
    const useSession = Boolean(sessionName && this.isManager(user.roleKey));
    const targetEmpId =
      employeeId && this.isManager(user.roleKey) ? employeeId : user.sub;
    const normalized = this.normalizePhone(remotePhone);
    if (!normalized) {
      throw new BadRequestException('رقم الهاتف غير صالح');
    }

    const res = await this.db.query(
      `DELETE FROM whatsapp_messages
       WHERE ${useSession ? 'session_name = $1' : 'employee_id = $1'} AND remote_phone = $2`,
      [useSession ? sessionName : targetEmpId, normalized],
    );
    this.events.emit('wa_update', {
      employeeId: targetEmpId,
      sessionName: sessionName || this.buildSessionName(targetEmpId),
      remotePhone: normalized,
      deleted: true,
    });
    return { ok: true, deletedCount: res.rowCount ?? 0 };
  }

  async getConversationMessages(
    user: TokenPayload,
    remotePhone: string,
    employeeId?: number,
    sessionName?: string,
  ): Promise<WhatsAppMessageRow[]> {
    const useSession = Boolean(sessionName && this.isManager(user.roleKey));
    const targetEmpId =
      employeeId && this.isManager(user.roleKey) ? employeeId : user.sub;
    const normalized = this.normalizePhone(remotePhone);

    const res = await this.db.query<WhatsAppMessageRow>(
      `SELECT m.*, c.full_name AS customer_name
       FROM whatsapp_messages m
       LEFT JOIN customers c ON c.id = m.customer_id
       WHERE ${useSession ? 'm.session_name = $1' : 'm.employee_id = $1'} AND m.remote_phone = $2
       ORDER BY m.sent_at ASC, m.id ASC
       LIMIT 200`,
      [useSession ? sessionName : targetEmpId, normalized],
    );
    return res.rows.map((r) => ({
      ...r,
      media_url: this.toProxyMediaUrl(r.media_url),
    }));
  }

  // =========================================================================
  // Sending Messages (Text + Media)
  // =========================================================================

  async sendMessage(
    user: TokenPayload,
    dto: {
      phone: string;
      text?: string;
      mediaUrl?: string;
      mediaType?: 'image' | 'video' | 'document';
      fileName?: string;
      employeeId?: number;
    },
  ): Promise<WhatsAppMessageRow> {
    const empId =
      dto.employeeId && this.isManager(user.roleKey) ? dto.employeeId : user.sub;
    const session = await this.ensureSessionRow(empId);
    let chatId = this.toWahaChatId(dto.phone);
    let remotePhone = this.normalizePhone(chatId);

    // Check if this conversation already has a stored chat_id (e.g. @lid) or if phone is a LID
    const storedRes = await this.db.query<{ chat_id: string | null }>(
      `SELECT chat_id FROM whatsapp_messages
       WHERE employee_id = $1 AND remote_phone = $2 AND chat_id IS NOT NULL
       ORDER BY id DESC LIMIT 1`,
      [empId, remotePhone],
    );
    const storedChatId = storedRes.rows[0]?.chat_id;
    if (storedChatId && storedChatId.endsWith('@lid')) {
      const resolved = await this.resolveLidToPhone(
        session.session_name,
        storedChatId,
      );
      if (resolved.pn && resolved.phone) {
        chatId = resolved.pn;
        remotePhone = resolved.phone;
      } else {
        chatId = storedChatId;
      }
    } else if (!dto.phone.includes('@') && remotePhone.length >= 14) {
      const resolved = await this.resolveLidToPhone(
        session.session_name,
        remotePhone,
      );
      if (resolved.pn && resolved.phone) {
        chatId = resolved.pn;
        remotePhone = resolved.phone;
      }
    }

    // Resolve/register contact LID in WAHA WEBJS before sending (prevents 500 No LID for user)
    if (!chatId.endsWith('@lid')) {
      const checkRes = await this.wahaFetch<{
        numberExists?: boolean;
        chatId?: string;
      }>(
        `/api/contacts/check-exists?phone=${encodeURIComponent(
          remotePhone,
        )}&session=${encodeURIComponent(session.session_name)}`,
      );
      if (checkRes.ok && checkRes.data?.chatId) {
        chatId = checkRes.data.chatId;
      }
    }

    const text = (dto.text || '').trim();
    const mediaUrl = (dto.mediaUrl || '').trim();
    if (!text && !mediaUrl) {
      throw new BadRequestException('يجب إدخال نص الرسالة أو رابط وسائط');
    }

    const mediaType = dto.mediaType || 'image';
    let wahaRes;
    if (mediaUrl) {
      if (mediaType === 'video') {
        wahaRes = await this.wahaFetch<{ id?: string }>('/api/sendVideo', {
          method: 'POST',
          body: JSON.stringify({
            session: session.session_name,
            chatId,
            file: { url: mediaUrl },
            caption: text || undefined,
          }),
        });
      } else if (mediaType === 'document') {
        wahaRes = await this.wahaFetch<{ id?: string }>('/api/sendFile', {
          method: 'POST',
          body: JSON.stringify({
            session: session.session_name,
            chatId,
            file: {
              url: mediaUrl,
              filename: dto.fileName || 'attachment',
            },
            caption: text || undefined,
          }),
        });
      } else {
        wahaRes = await this.wahaFetch<{ id?: string }>('/api/sendImage', {
          method: 'POST',
          body: JSON.stringify({
            session: session.session_name,
            chatId,
            file: { url: mediaUrl },
            caption: text || undefined,
          }),
        });
      }
    } else {
      wahaRes = await this.wahaFetch<{ id?: string }>('/api/sendText', {
        method: 'POST',
        body: JSON.stringify({
          session: session.session_name,
          chatId,
          text,
        }),
      });
    }

    if (!wahaRes.ok) {
      throw new BadRequestException(
        `فشل إرسال الرسالة عبر WAHA (${wahaRes.status || 'غير متصل'}). تأكد من ربط جلسة الواتساب.`,
      );
    }

    const matchedCustomer = await this.matchCustomerByPhone(remotePhone);
    const wahaMsgId = this.extractWahaMessageId(wahaRes.data?.id);
    const inserted = await this.db.query<WhatsAppMessageRow>(
      `INSERT INTO whatsapp_messages (
         employee_id, session_name, waha_message_id, chat_id, remote_jid, remote_phone,
         remote_name, customer_id, direction, message_type, body, media_url, status, sent_at
       )
       VALUES ($1, $2, $3, $4, $4, $5, $6, $7, 'outbound', $8, $9, $10, 'sent', NOW())
       RETURNING *`,
      [
        empId,
        session.session_name,
        wahaMsgId,
        chatId,
        remotePhone,
        matchedCustomer?.name ?? null,
        matchedCustomer?.id ?? null,
        mediaUrl ? mediaType : 'text',
        text || null,
        mediaUrl || null,
      ],
    );

    const msgRow = inserted.rows[0];
    this.events.emit('wa_update', {
      employeeId: empId,
      sessionName: session.session_name,
      remotePhone,
      direction: 'outbound',
    });
    // Sync outbound message to Chatwoot in background
    this.syncMessageToChatwoot(session, msgRow, 'outgoing').catch((err) => {
      this.logger.warn(`Chatwoot sync error: ${String(err)}`);
    });

    return msgRow;
  }

  async syncCustomerAvatarFromWhatsApp(
    user: TokenPayload,
    customerId: number,
    phone: string,
    employeeId?: number,
  ) {
    const pfp = await this.getContactProfilePicture(user, phone, employeeId);
    if (!pfp.profilePictureURL) {
      throw new BadRequestException(
        'لا توجد صورة ملف شخصي متاحة لهذا الرقم على الواتساب',
      );
    }
    await this.db.query(
      `UPDATE customers SET avatar_url = $1, updated_at = NOW() WHERE id = $2`,
      [pfp.profilePictureURL, customerId],
    );
    return { ok: true, avatarUrl: pfp.profilePictureURL };
  }

  async searchCustomers(q: string) {
    const term = String(q || '').trim();
    const res = await this.db.query<{
      id: number;
      full_name: string;
      phone: string;
      company_name: string | null;
      avatar_url: string | null;
    }>(
      `SELECT id, full_name, phone, company_name, avatar_url
       FROM customers
       WHERE full_name ILIKE '%' || $1 || '%'
          OR phone ILIKE '%' || $1 || '%'
          OR COALESCE(company_name, '') ILIKE '%' || $1 || '%'
       ORDER BY id DESC
       LIMIT 15`,
      [term],
    );
    return res.rows;
  }

  async createAndLinkCustomer(
    user: TokenPayload,
    dto: {
      fullName: string;
      phone: string;
      companyName?: string;
      email?: string;
      employeeId?: number;
    },
  ) {
    const fullName = String(dto.fullName || '').trim();
    const normalizedPhone = this.normalizePhone(dto.phone);
    if (!fullName || !normalizedPhone) {
      throw new BadRequestException('الاسم ورقم الهاتف مطلوبان');
    }

    const empId =
      dto.employeeId && this.isManager(user.roleKey) ? dto.employeeId : user.sub;
    let avatarUrl: string | null = null;
    try {
      const pfp = await this.getContactProfilePicture(
        user,
        normalizedPhone,
        empId,
      );
      avatarUrl = pfp.profilePictureURL;
    } catch {
      avatarUrl = null;
    }

    const existing = await this.matchCustomerByPhone(normalizedPhone);
    let customerId: number;
    if (existing) {
      customerId = existing.id;
    } else {
      const inserted = await this.db.query<{ id: number }>(
        `INSERT INTO customers (
           full_name, phone, company_name, email, status, assigned_sales_id, created_by_id, avatar_url
         )
         VALUES ($1, $2, $3, $4, 'جديد', $5, $6, $7)
         RETURNING id`,
        [
          fullName,
          normalizedPhone,
          dto.companyName?.trim() || null,
          dto.email?.trim() || null,
          empId,
          user.sub,
          avatarUrl,
        ],
      );
      customerId = inserted.rows[0].id;
    }

    await this.db.query(
      `UPDATE whatsapp_messages
       SET customer_id = $1, remote_name = COALESCE(remote_name, $2)
       WHERE remote_phone = $3`,
      [customerId, fullName, normalizedPhone],
    );

    this.events.emit('wa_update', {
      employeeId: empId,
      remotePhone: normalizedPhone,
    });

    return { ok: true, customerId, avatarUrl };
  }

  async linkExistingCustomer(
    user: TokenPayload,
    dto: { customerId: number; phone: string },
  ) {
    const customerId = Number(dto.customerId);
    const normalizedPhone = this.normalizePhone(dto.phone);
    if (!customerId || !normalizedPhone) {
      throw new BadRequestException('العميل ورقم الهاتف مطلوبان');
    }

    await this.db.query(
      `INSERT INTO customer_phones (customer_id, phone, label)
       SELECT $1, $2, 'واتساب'
       WHERE NOT EXISTS (
         SELECT 1 FROM customer_phones WHERE customer_id = $1 AND phone = $2
       )`,
      [customerId, normalizedPhone],
    );

    await this.db.query(
      `UPDATE whatsapp_messages SET customer_id = $1 WHERE remote_phone = $2`,
      [customerId, normalizedPhone],
    );

    this.events.emit('wa_update', {
      employeeId: user.sub,
      remotePhone: normalizedPhone,
    });

    return { ok: true, customerId };
  }

  async getContactProfilePicture(
    user: TokenPayload,
    phone: string,
    employeeId?: number,
  ): Promise<{ profilePictureURL: string | null }> {
    const empId =
      employeeId && this.isManager(user.roleKey) ? employeeId : user.sub;
    const session = await this.ensureSessionRow(empId);
    const chatId = this.toWahaChatId(phone);
    const cacheKey = `wa:pfp:${session.session_name}:${chatId}`;
    const cached = await this.redisGet(cacheKey);
    if (cached !== null) {
      return { profilePictureURL: cached || null };
    }
    const res = await this.wahaFetch<{ profilePictureURL?: string | null }>(
      `/api/contacts/profile-picture?contactId=${encodeURIComponent(
        chatId,
      )}&session=${encodeURIComponent(session.session_name)}`,
    );
    const url = res.ok ? res.data?.profilePictureURL ?? null : null;
    await this.redisSetEx(cacheKey, 1800, url || '');
    return { profilePictureURL: url };
  }

  // =========================================================================
  // Chatwoot Synchronization
  // =========================================================================

  private async syncMessageToChatwoot(
    session: WhatsAppSessionRow,
    msg: WhatsAppMessageRow,
    messageType: 'incoming' | 'outgoing',
  ): Promise<void> {
    if (!this.chatwootToken) return;
    const inboxId = session.chatwoot_inbox_id ?? this.chatwootDefaultInboxId;
    if (!inboxId) return;

    // 1. Find or create contact in Chatwoot with name priority:
    // 1) Company saved name, 2) WhatsApp pushname, 3) Phone number
    let displayName = msg.customer_name?.trim() || msg.remote_name?.trim() || '';
    if (!displayName) {
      displayName =
        (await this.fetchWahaContactPushName(session.session_name, msg.chat_id)) ||
        `+${msg.remote_phone}`;
    }

    const searchRes = await this.chatwootFetch<{
      payload?: Array<{ id: number; name?: string }>;
    }>(
      `/api/v1/accounts/${this.chatwootAccountId}/contacts/search?q=${encodeURIComponent(
        msg.remote_phone,
      )}`,
    );

    let contactId = searchRes.data?.payload?.[0]?.id;
    const existingName = searchRes.data?.payload?.[0]?.name || '';
    if (!contactId) {
      const createdContact = await this.chatwootFetch<{
        payload?: { contact?: { id: number } };
      }>(`/api/v1/accounts/${this.chatwootAccountId}/contacts`, {
        method: 'POST',
        body: JSON.stringify({
          inbox_id: inboxId,
          name: displayName,
          phone_number: `+${msg.remote_phone}`,
          identifier: msg.remote_phone,
        }),
      });
      contactId = createdContact.data?.payload?.contact?.id;
    } else if (
      displayName &&
      displayName !== existingName &&
      !displayName.startsWith('+')
    ) {
      // Keep Chatwoot contact name updated with company name / pushname
      await this.chatwootFetch(
        `/api/v1/accounts/${this.chatwootAccountId}/contacts/${contactId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: displayName,
            phone_number: `+${msg.remote_phone}`,
          }),
        },
      );
    }
    if (!contactId) return;

    // 2. Find existing open conversation for this contact + inbox, or create one
    let conversationId = msg.chatwoot_conversation_id;
    if (!conversationId) {
      const cachedConv = await this.redisGet(
        `cw:conv:${session.session_name}:${msg.remote_phone}`,
      );
      if (cachedConv && Number(cachedConv) > 0) {
        conversationId = Number(cachedConv);
      }
    }

    if (!conversationId) {
      const convRes = await this.chatwootFetch<{ id?: number }>(
        `/api/v1/accounts/${this.chatwootAccountId}/conversations`,
        {
          method: 'POST',
          body: JSON.stringify({
            source_id: msg.remote_phone,
            inbox_id: inboxId,
            contact_id: contactId,
            assignee_id: session.chatwoot_agent_id ?? undefined,
          }),
        },
      );
      conversationId = convRes.data?.id ?? null;
      if (conversationId) {
        await this.redisSetEx(
          `cw:conv:${session.session_name}:${msg.remote_phone}`,
          86400,
          String(conversationId),
        );
      }
    }
    if (!conversationId) return;

    // 3. Post message to Chatwoot conversation (mark echo guard first)
    const cwContent =
      msg.body || (msg.media_url ? `[وسائط] ${msg.media_url}` : '');
    if (cwContent) {
      const echoKey = `cw:echo:${conversationId}:${Buffer.from(cwContent).toString('base64').slice(0, 32)}`;
      await this.redisSetEx(echoKey, 20, '1');
    }
    const cwMsgRes = await this.chatwootFetch<{ id?: number }>(
      `/api/v1/accounts/${this.chatwootAccountId}/conversations/${conversationId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          content: cwContent,
          message_type: messageType,
          private: false,
        }),
      },
    );

    if (cwMsgRes.ok) {
      await this.db.query(
        `UPDATE whatsapp_messages
         SET chatwoot_conversation_id = $1,
             chatwoot_message_id = $2
         WHERE id = $3`,
        [conversationId, cwMsgRes.data?.id ?? null, msg.id],
      );
    }
  }

  // =========================================================================
  // Webhooks (WAHA -> ERP + Chatwoot, Chatwoot -> WAHA)
  // =========================================================================

  async handleWahaWebhook(payload: Record<string, unknown>) {
    const event = String(payload?.event || '');
    const sessionName = String(payload?.session || '');
    if (!sessionName) return { ok: true, ignored: true };

    const sessionRes = await this.db.query<WhatsAppSessionRow>(
      `SELECT * FROM employee_whatsapp_sessions WHERE session_name = $1`,
      [sessionName],
    );
    const session = sessionRes.rows[0];
    if (!session) return { ok: true, ignored: true };

    if (event === 'session.status') {
      const data = (payload.payload || {}) as Record<string, unknown>;
      const mapped = this.mapWahaStatus(String(data.status || ''));
      const qrDataUrl =
        mapped === 'scan_qr' ? await this.fetchWahaQrDataUrl(sessionName) : null;

      await this.db.query(
        `UPDATE employee_whatsapp_sessions
         SET status = $1,
             qr_code_data_url = $2,
             last_connected_at = CASE WHEN $1 = 'connected' THEN NOW() ELSE last_connected_at END,
             updated_at = NOW()
         WHERE id = $3`,
        [mapped, qrDataUrl, session.id],
      );
      await this.redisSetEx(`wa:status:${sessionName}`, 60, mapped);
      if (mapped === 'connected') {
        void this.catchUpSession(sessionName);
      }
      return { ok: true, event, status: mapped };
    }

    if (event === 'message' || event === 'message.any') {
      const msg = (payload.payload || {}) as Record<string, unknown>;
      const wahaMessageId = this.extractWahaMessageId(msg.id) || '';
      const fromMe = Boolean(msg.fromMe);
      let chatId = String((fromMe ? msg.to : msg.from) || msg.chatId || '');
      if (!chatId || chatId.endsWith('@g.us') || chatId === 'status@broadcast') {
        return { ok: true, skipped: 'group_or_status' };
      }

      // Resolve @lid to real phone number via WAHA LIDs API so phone number is accurate
      let resolvedChatId = chatId;
      if (chatId.endsWith('@lid')) {
        const resolved = await this.resolveLidToPhone(sessionName, chatId);
        if (resolved.pn) {
          resolvedChatId = resolved.pn;
        }
      }

      const remotePhone = this.normalizePhone(resolvedChatId);
      if (!remotePhone) return { ok: true, skipped: 'no_phone' };
      chatId = resolvedChatId;

      // Deduplicate via Redis + DB
      if (wahaMessageId) {
        const seen = await this.redisGet(`wa:dedup:${wahaMessageId}`);
        if (seen) return { ok: true, deduplicated: true };
        await this.redisSetEx(`wa:dedup:${wahaMessageId}`, 300, '1');

        const existing = await this.db.query<{ id: number }>(
          `SELECT id FROM whatsapp_messages WHERE waha_message_id = $1`,
          [wahaMessageId],
        );
        if (existing.rows.length > 0) return { ok: true, deduplicated: true };
      }

      const body = typeof msg.body === 'string' ? msg.body : '';
      // On outbound messages (fromMe=true), _data.notifyName is the employee's own WhatsApp name, NOT the recipient's!
      const rawNotifyName =
        !fromMe &&
        typeof (msg._data as Record<string, unknown> | undefined)?.notifyName === 'string'
          ? String((msg._data as Record<string, unknown>).notifyName)
          : null;
      const notifyName =
        rawNotifyName ||
        (await this.fetchWahaContactPushName(sessionName, chatId));
      const rawMediaUrl =
        typeof (msg.media as Record<string, unknown> | undefined)?.url === 'string'
          ? String((msg.media as Record<string, unknown>).url)
          : null;
      const mediaUrl = this.toProxyMediaUrl(rawMediaUrl);
      const mimeType =
        typeof (msg.media as Record<string, unknown> | undefined)?.mimetype === 'string'
          ? String((msg.media as Record<string, unknown>).mimetype)
          : '';
      const msgType = !mediaUrl
        ? 'text'
        : mimeType.startsWith('video/')
          ? 'video'
          : mimeType.startsWith('image/')
            ? 'image'
            : 'document';

      // Prevent duplicate when sendMessage() just saved this outbound message milliseconds ago
      if (fromMe) {
        const recentOutbound = await this.db.query<{ id: number }>(
          `SELECT id FROM whatsapp_messages
           WHERE employee_id = $1
             AND remote_phone = $2
             AND direction = 'outbound'
             AND sent_at > NOW() - INTERVAL '20 seconds'
             AND (COALESCE(body, '') = $3 OR (media_url IS NOT NULL AND $4::text IS NOT NULL))
           ORDER BY id DESC LIMIT 1`,
          [session.employee_id, remotePhone, body, mediaUrl],
        );
        if (recentOutbound.rows.length > 0) {
          if (wahaMessageId) {
            await this.db.query(
              `UPDATE whatsapp_messages SET waha_message_id = COALESCE(waha_message_id, $1) WHERE id = $2`,
              [wahaMessageId, recentOutbound.rows[0].id],
            );
          }
          return { ok: true, deduplicated: 'recent_outbound' };
        }
      }

      const matchedCustomer = await this.matchCustomerByPhone(remotePhone);
      const direction: 'inbound' | 'outbound' = fromMe ? 'outbound' : 'inbound';

      const inserted = await this.db.query<WhatsAppMessageRow>(
        `INSERT INTO whatsapp_messages (
           employee_id, session_name, waha_message_id, chat_id, remote_jid, remote_phone,
           remote_name, customer_id, direction, message_type, body, media_url, status, sent_at
         )
         VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
         ON CONFLICT (waha_message_id) WHERE waha_message_id IS NOT NULL DO NOTHING
         RETURNING *`,
        [
          session.employee_id,
          sessionName,
          wahaMessageId || null,
          chatId,
          remotePhone,
          matchedCustomer?.name ?? notifyName,
          matchedCustomer?.id ?? null,
          direction,
          msgType,
          body || null,
          mediaUrl,
          direction === 'inbound' ? 'received' : 'sent',
        ],
      );

      const savedRow = inserted.rows[0];
      if (!savedRow) {
        return { ok: true, deduplicated: true };
      }

      this.events.emit('wa_update', {
        employeeId: session.employee_id,
        sessionName,
        remotePhone,
        direction,
      });

      if (direction === 'inbound') {
        await this.notifications.safeDispatch({
          recipientIds: [session.employee_id],
          type: 'whatsapp_inbound',
          category: 'customers',
          priority: 'normal',
          title: `رسالة واتساب جديدة من ${matchedCustomer?.name || notifyName || remotePhone}`,
          message: body ? body.slice(0, 120) : 'رسالة وسائط جديدة',
          actionUrl: '/crm/whatsapp',
          entityType: 'whatsapp_message',
          entityId: savedRow.id,
        });
      }

      this.syncMessageToChatwoot(
        session,
        savedRow,
        direction === 'inbound' ? 'incoming' : 'outgoing',
      ).catch((err) => {
        this.logger.warn(`Chatwoot sync error: ${String(err)}`);
      });

      return { ok: true, savedId: savedRow.id };
    }

    if (event === 'call.received') {
      const call = (payload.payload || {}) as Record<string, unknown>;
      const callId = String(call.id || '').trim();
      const rawCallerId = String(call.from || '').trim();
      if (!callId || !rawCallerId) {
        return { ok: true, skipped: 'invalid_call_payload' };
      }
      const isVideo = Boolean(call.isVideo);
      const isGroup = Boolean(call.isGroup);
      const tsSec = Number(call.timestamp || 0);
      const calledAt = tsSec > 0 ? new Date(tsSec * 1000) : new Date();

      let resolvedCaller = rawCallerId;
      if (rawCallerId.endsWith('@lid')) {
        const resolved = await this.resolveLidToPhone(sessionName, rawCallerId);
        if (resolved.pn) resolvedCaller = resolved.pn;
      }
      const phoneNumber = this.normalizePhone(resolvedCaller) || null;
      const matchedCustomer = phoneNumber
        ? await this.matchCustomerByPhone(phoneNumber)
        : null;
      const pushName = await this.fetchWahaContactPushName(
        sessionName,
        rawCallerId,
      );
      const callerName =
        matchedCustomer?.name ||
        pushName ||
        (phoneNumber ? `+${phoneNumber}` : rawCallerId);

      await this.db.query(
        `INSERT INTO whatsapp_calls (
           employee_id, session_name, call_id, caller_id, phone_number,
           caller_name, customer_id, call_type, is_group, status, called_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'received', $10)
         ON CONFLICT (call_id) DO NOTHING`,
        [
          session.employee_id,
          sessionName,
          callId,
          rawCallerId,
          phoneNumber,
          callerName,
          matchedCustomer?.id ?? null,
          isVideo ? 'video' : 'audio',
          isGroup,
          calledAt.toISOString(),
        ],
      );

      // Also insert a call event bubble inside whatsapp_messages so it appears in the chat thread
      if (phoneNumber) {
        const callBody = isVideo
          ? '📹 مكالمة واتساب فيديو واردة'
          : '📞 مكالمة واتساب صوتية واردة';
        await this.db.query(
          `INSERT INTO whatsapp_messages (
             employee_id, session_name, waha_message_id, chat_id, remote_jid, remote_phone,
             remote_name, customer_id, direction, message_type, body, status, sent_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'inbound', 'call', $9, 'received', $10)
           ON CONFLICT (waha_message_id) WHERE waha_message_id IS NOT NULL DO NOTHING`,
          [
            session.employee_id,
            sessionName,
            `call_${callId}`,
            resolvedCaller,
            rawCallerId,
            phoneNumber,
            callerName,
            matchedCustomer?.id ?? null,
            callBody,
            calledAt.toISOString(),
          ],
        );
      }

      await this.notifications.safeDispatch({
        recipientIds: [session.employee_id],
        type: 'whatsapp_call',
        category: 'customers',
        priority: 'high',
        title: `مكالمة واتساب ${isVideo ? 'فيديو' : 'صوتية'} واردة من ${callerName}`,
        message: phoneNumber ? `+${phoneNumber}` : rawCallerId,
        actionUrl: '/crm/whatsapp/my',
        entityType: 'whatsapp_call',
        entityId: null,
      });

      this.events.emit('wa_update', {
        employeeId: session.employee_id,
        sessionName,
        remotePhone: phoneNumber || undefined,
        callEvent: 'call.received',
        callId,
        callerName,
        phoneNumber,
        callType: isVideo ? 'video' : 'audio',
      });

      return { ok: true, event, callId };
    }

    if (event === 'call.accepted' || event === 'call.rejected') {
      const call = (payload.payload || {}) as Record<string, unknown>;
      const callId = String(call.id || '').trim();
      if (!callId) return { ok: true, skipped: 'no_call_id' };
      const newStatus = event === 'call.accepted' ? 'accepted' : 'rejected';
      await this.db.query(
        `UPDATE whatsapp_calls SET status = $1, updated_at = NOW() WHERE call_id = $2`,
        [newStatus, callId],
      );
      this.events.emit('wa_update', {
        employeeId: session.employee_id,
        sessionName,
        callEvent: event,
        callId,
      });
      return { ok: true, event, callId, status: newStatus };
    }

    return { ok: true, ignored: event };
  }

  async handleChatwootWebhook(payload: Record<string, unknown>) {
    const event = String(payload?.event || '');
    if (event !== 'message_created') return { ok: true, ignored: event };

    const messageType = String(payload?.message_type || '');
    const isPrivate = Boolean(payload?.private);
    // Only forward agent outgoing public messages
    if (messageType !== 'outgoing' || isPrivate) {
      return { ok: true, skipped: true };
    }

    const cwMessageId = Number(payload?.id || 0);
    if (cwMessageId > 0) {
      const existing = await this.db.query<{ id: number }>(
        `SELECT id FROM whatsapp_messages WHERE chatwoot_message_id = $1`,
        [cwMessageId],
      );
      if (existing.rows.length > 0) {
        return { ok: true, deduplicated: true };
      }
    }

    const conversation = (payload?.conversation || {}) as Record<string, unknown>;
    const inboxId = Number(conversation?.inbox_id || 0);
    const meta = (conversation?.meta || {}) as Record<string, unknown>;
    const sender = (meta?.sender || {}) as Record<string, unknown>;
    const rawPhone = String(sender?.phone_number || sender?.identifier || '');
    const normalizedPhone = this.normalizePhone(rawPhone);
    if (!normalizedPhone) return { ok: true, skipped: 'no_phone' };

    const sessionRes = await this.db.query<WhatsAppSessionRow>(
      `SELECT * FROM employee_whatsapp_sessions
       WHERE chatwoot_inbox_id = $1 OR ($1 > 0 AND status = 'connected')
       ORDER BY CASE WHEN chatwoot_inbox_id = $1 THEN 0 ELSE 1 END, id ASC
       LIMIT 1`,
      [inboxId],
    );
    const session = sessionRes.rows[0];
    if (!session) return { ok: true, skipped: 'no_session' };

    const content = String(payload?.content || '').trim();
    if (!content || content.startsWith('[وسائط]')) {
      return { ok: true, skipped: 'empty_or_media_marker' };
    }
    const convId = Number(conversation?.id || 0);
    if (convId > 0) {
      const echoKey = `cw:echo:${convId}:${Buffer.from(content).toString('base64').slice(0, 32)}`;
      const isEcho = await this.redisGet(echoKey);
      if (isEcho) return { ok: true, deduplicated: 'chatwoot_echo' };
    }

    const chatId = this.toWahaChatId(normalizedPhone);
    const wahaRes = await this.wahaFetch<{ id?: string }>('/api/sendText', {
      method: 'POST',
      body: JSON.stringify({
        session: session.session_name,
        chatId,
        text: content,
      }),
    });

    if (wahaRes.ok) {
      const matchedCustomer = await this.matchCustomerByPhone(normalizedPhone);
      await this.db.query(
        `INSERT INTO whatsapp_messages (
           employee_id, session_name, waha_message_id, chat_id, remote_jid, remote_phone,
           remote_name, customer_id, direction, message_type, body, status,
           chatwoot_conversation_id, chatwoot_message_id, sent_at
         )
         VALUES ($1, $2, $3, $4, $4, $5, $6, $7, 'outbound', 'text', $8, 'sent', $9, $10, NOW())`,
        [
          session.employee_id,
          session.session_name,
          wahaRes.data?.id ?? null,
          chatId,
          normalizedPhone,
          matchedCustomer?.name ?? null,
          matchedCustomer?.id ?? null,
          content,
          Number(conversation?.id || 0) || null,
          cwMessageId || null,
        ],
      );
    }

    return { ok: true, forwarded: wahaRes.ok };
  }

  // =========================================================================
  // Contact PushName + Catch-up Sync Engine + Transactional Outbox
  // =========================================================================

  private async fetchWahaContactPushName(
    sessionName: string,
    chatId: string,
  ): Promise<string | null> {
    if (!sessionName || !chatId) return null;
    const cacheKey = `wa:push:${sessionName}:${chatId}`;
    const cached = await this.redisGet(cacheKey);
    if (cached !== null) return cached || null;

    const res = await this.wahaFetch<{
      pushname?: string | null;
      name?: string | null;
      shortName?: string | null;
    }>(
      `/api/contacts?contactId=${encodeURIComponent(
        chatId,
      )}&session=${encodeURIComponent(sessionName)}`,
    );
    const resolved =
      res.ok && res.data
        ? res.data.pushname?.trim() ||
          res.data.name?.trim() ||
          res.data.shortName?.trim() ||
          null
        : null;
    await this.redisSetEx(cacheKey, 1800, resolved || '');
    return resolved;
  }

  private async enqueueOutbox(
    messageId: number,
    sessionName: string,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO whatsapp_outbox (message_id, session_name, status)
       VALUES ($1, $2, 'pending')
       ON CONFLICT (message_id) DO NOTHING`,
      [messageId, sessionName],
    );
  }

  async processOutbox(): Promise<void> {
    if (!this.chatwootToken) return;
    const pending = await this.db.query<{
      outbox_id: number;
      message_id: number;
      session_name: string;
      retry_count: number;
    }>(
      `SELECT id AS outbox_id, message_id, session_name, retry_count
       FROM whatsapp_outbox
       WHERE status IN ('pending', 'failed')
         AND retry_count < 5
         AND next_retry_at <= NOW()
       ORDER BY id ASC
       LIMIT 15`,
    );
    for (const item of pending.rows) {
      try {
        await this.db.query(
          `UPDATE whatsapp_outbox SET status = 'processing', updated_at = NOW() WHERE id = $1`,
          [item.outbox_id],
        );
        const msgRes = await this.db.query<WhatsAppMessageRow>(
          `SELECT m.*, c.full_name AS customer_name
           FROM whatsapp_messages m
           LEFT JOIN customers c ON c.id = m.customer_id
           WHERE m.id = $1`,
          [item.message_id],
        );
        const sessRes = await this.db.query<WhatsAppSessionRow>(
          `SELECT * FROM employee_whatsapp_sessions WHERE session_name = $1`,
          [item.session_name],
        );
        const msg = msgRes.rows[0];
        const sess = sessRes.rows[0];
        if (!msg || !sess) {
          await this.db.query(
            `UPDATE whatsapp_outbox SET status = 'sent', updated_at = NOW() WHERE id = $1`,
            [item.outbox_id],
          );
          continue;
        }
        if (msg.chatwoot_message_id) {
          await this.db.query(
            `UPDATE whatsapp_outbox SET status = 'sent', updated_at = NOW() WHERE id = $1`,
            [item.outbox_id],
          );
          continue;
        }
        await this.syncMessageToChatwoot(
          sess,
          msg,
          msg.direction === 'inbound' ? 'incoming' : 'outgoing',
        );
        await this.db.query(
          `UPDATE whatsapp_outbox SET status = 'sent', last_error = NULL, updated_at = NOW() WHERE id = $1`,
          [item.outbox_id],
        );
      } catch (err) {
        const nextRetrySec = Math.min(300, (item.retry_count + 1) * 30);
        await this.db.query(
          `UPDATE whatsapp_outbox
           SET status = 'failed',
               retry_count = retry_count + 1,
               last_error = $1,
               next_retry_at = NOW() + ($2 || ' seconds')::interval,
               updated_at = NOW()
           WHERE id = $3`,
          [String(err).slice(0, 300), String(nextRetrySec), item.outbox_id],
        );
      }
    }
  }

  async catchUpAllActiveSessions(): Promise<void> {
    const wahaRes = await this.wahaFetch<
      Array<{ name: string; status?: string }>
    >('/api/sessions?all=true');
    if (!wahaRes.ok || !Array.isArray(wahaRes.data)) return;

    for (const s of wahaRes.data) {
      if (this.mapWahaStatus(s.status) === 'connected') {
        await this.catchUpSession(s.name);
      }
    }
  }

  async catchUpSession(sessionName: string): Promise<{
    ok: boolean;
    imported: number;
  }> {
    if (this.activeCatchups.has(sessionName)) {
      return { ok: true, imported: 0 };
    }
    this.activeCatchups.add(sessionName);
    let totalImported = 0;

    try {
      const sessRes = await this.db.query<WhatsAppSessionRow>(
        `SELECT * FROM employee_whatsapp_sessions WHERE session_name = $1`,
        [sessionName],
      );
      const session = sessRes.rows[0];
      if (!session) return { ok: false, imported: 0 };

      const until = Math.floor(Date.now() / 1000) - 5;
      let offset = 0;
      const limit = 50;

      while (true) {
        const chatsRes = await this.wahaFetch<
          Array<{ id: string; name?: string }>
        >(
          `/api/${encodeURIComponent(sessionName)}/chats?limit=${limit}&offset=${offset}`,
        );
        if (!chatsRes.ok || !Array.isArray(chatsRes.data) || chatsRes.data.length === 0) {
          break;
        }
        for (const chat of chatsRes.data) {
          const cid = String(chat.id || '');
          if (!cid || cid.endsWith('@g.us') || cid === 'status@broadcast') {
            continue;
          }
          totalImported += await this.catchUpChat(
            session,
            cid,
            until,
            chat.name || null,
          );
        }
        if (chatsRes.data.length < limit) break;
        offset += limit;
      }

      if (totalImported > 0) {
        this.events.emit('wa_update', {
          employeeId: session.employee_id,
          sessionName,
        });
      }
      return { ok: true, imported: totalImported };
    } finally {
      this.activeCatchups.delete(sessionName);
    }
  }

  private async catchUpChat(
    session: WhatsAppSessionRow,
    rawChatId: string,
    until: number,
    chatDisplayName: string | null,
  ): Promise<number> {
    let imported = 0;
    try {
      const cpRes = await this.db.query<{ last_fetched_at: string }>(
        `SELECT last_fetched_at FROM whatsapp_sync_checkpoints
         WHERE session_name = $1 AND chat_id = $2`,
        [session.session_name, rawChatId],
      );
      const since = cpRes.rows[0]
        ? Math.floor(new Date(cpRes.rows[0].last_fetched_at).getTime() / 1000) - 120
        : until - 24 * 60 * 60;

      let resolvedChatId = rawChatId;
      if (rawChatId.endsWith('@lid')) {
        const resolved = await this.resolveLidToPhone(session.session_name, rawChatId);
        if (resolved.pn) resolvedChatId = resolved.pn;
      }
      const remotePhone = this.normalizePhone(resolvedChatId);
      if (!remotePhone) return 0;

      const matchedCustomer = await this.matchCustomerByPhone(remotePhone);
      const pushName =
        chatDisplayName ||
        (await this.fetchWahaContactPushName(session.session_name, rawChatId));

      let offset = 0;
      const limit = 100;
      while (true) {
        const msgsRes = await this.wahaFetch<Array<Record<string, unknown>>>(
          `/api/${encodeURIComponent(session.session_name)}/chats/${encodeURIComponent(
            rawChatId,
          )}/messages?limit=${limit}&offset=${offset}&filter.timestamp.gte=${since}&filter.timestamp.lte=${until}&downloadMedia=true`,
        );
        if (!msgsRes.ok || !Array.isArray(msgsRes.data) || msgsRes.data.length === 0) {
          break;
        }
        for (const msg of msgsRes.data) {
          const wahaId = this.extractWahaMessageId(msg.id);
          if (!wahaId) continue;
          const fromMe = Boolean(msg.fromMe);
          const body = typeof msg.body === 'string' ? msg.body : '';
          const rawMediaUrl =
            typeof (msg.media as Record<string, unknown> | undefined)?.url === 'string'
              ? String((msg.media as Record<string, unknown>).url)
              : null;
          const mediaUrl = this.toProxyMediaUrl(rawMediaUrl);
          const tsSec = Number(msg.timestamp || 0);
          const sentAt = tsSec > 0 ? new Date(tsSec * 1000) : new Date();
          const direction: 'inbound' | 'outbound' = fromMe ? 'outbound' : 'inbound';

          const ins = await this.db.query<{ id: number }>(
            `INSERT INTO whatsapp_messages (
               employee_id, session_name, waha_message_id, chat_id, remote_jid, remote_phone,
               remote_name, customer_id, direction, message_type, body, media_url, status, sent_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
             ON CONFLICT (waha_message_id) WHERE waha_message_id IS NOT NULL DO NOTHING
             RETURNING id`,
            [
              session.employee_id,
              session.session_name,
              wahaId,
              resolvedChatId,
              rawChatId,
              remotePhone,
              matchedCustomer?.name ?? pushName,
              matchedCustomer?.id ?? null,
              direction,
              mediaUrl ? 'media' : 'text',
              body || null,
              mediaUrl,
              direction === 'inbound' ? 'received' : 'sent',
              sentAt.toISOString(),
            ],
          );
          if (ins.rows[0]) {
            imported += 1;
            await this.enqueueOutbox(ins.rows[0].id, session.session_name);
          }
        }
        if (msgsRes.data.length < limit) break;
        offset += limit;
      }

      await this.db.query(
        `INSERT INTO whatsapp_sync_checkpoints (session_name, chat_id, last_fetched_at, sync_status, updated_at)
         VALUES ($1, $2, $3, 'idle', NOW())
         ON CONFLICT (session_name, chat_id)
         DO UPDATE SET last_fetched_at = EXCLUDED.last_fetched_at, sync_status = 'idle', last_sync_error = NULL, updated_at = NOW()`,
        [session.session_name, rawChatId, new Date(until * 1000).toISOString()],
      );
    } catch (err) {
      await this.db.query(
        `INSERT INTO whatsapp_sync_checkpoints (session_name, chat_id, sync_status, last_sync_error, updated_at)
         VALUES ($1, $2, 'failed', $3, NOW())
         ON CONFLICT (session_name, chat_id)
         DO UPDATE SET sync_status = 'failed', last_sync_error = $3, updated_at = NOW()`,
        [session.session_name, rawChatId, String(err).slice(0, 300)],
      );
    }
    return imported;
  }

  async listCalls(
    user: TokenPayload,
    filters?: {
      employeeId?: number;
      sessionName?: string;
      customerId?: number;
      limit?: number;
    },
  ) {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters?.customerId) {
      params.push(filters.customerId);
      conditions.push(`wc.customer_id = $${params.length}`);
    } else if (filters?.sessionName && this.isManager(user.roleKey)) {
      params.push(filters.sessionName);
      conditions.push(`wc.session_name = $${params.length}`);
    } else if (filters?.employeeId && this.isManager(user.roleKey)) {
      params.push(filters.employeeId);
      conditions.push(`wc.employee_id = $${params.length}`);
    } else if (!this.isManager(user.roleKey)) {
      params.push(user.sub);
      conditions.push(`wc.employee_id = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number(filters?.limit || 50), 1), 200);
    params.push(limit);

    const res = await this.db.query<{
      id: number;
      employee_id: number;
      employee_name: string;
      session_name: string;
      call_id: string;
      caller_id: string;
      phone_number: string | null;
      caller_name: string | null;
      customer_id: number | null;
      customer_name: string | null;
      customer_avatar_url: string | null;
      call_type: 'audio' | 'video';
      is_group: boolean;
      status: string;
      called_at: string;
    }>(
      `SELECT wc.*,
              e.full_name AS employee_name,
              c.full_name AS customer_name,
              c.avatar_url AS customer_avatar_url
       FROM whatsapp_calls wc
       JOIN employees e ON e.id = wc.employee_id
       LEFT JOIN customers c ON c.id = wc.customer_id
       ${where}
       ORDER BY wc.called_at DESC, wc.id DESC
       LIMIT $${params.length}`,
      params,
    );
    return res.rows;
  }

  async getSyncStats() {
    const [msgCount, outboxCounts, cpCount] = await Promise.all([
      this.db.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM whatsapp_messages`),
      this.db.query<{ status: string; count: string }>(
        `SELECT status, COUNT(*)::text AS count FROM whatsapp_outbox GROUP BY status`,
      ),
      this.db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM whatsapp_sync_checkpoints`,
      ),
    ]);
    const outMap = new Map(outboxCounts.rows.map((r) => [r.status, Number(r.count)]));
    return {
      totalMessages: Number(msgCount.rows[0]?.count || 0),
      pendingOutbox: (outMap.get('pending') || 0) + (outMap.get('processing') || 0),
      failedOutbox: outMap.get('failed') || 0,
      syncedCheckpoints: Number(cpCount.rows[0]?.count || 0),
      activeCatchups: Array.from(this.activeCatchups),
    };
  }

  async triggerCatchUp(user: TokenPayload, sessionName?: string) {
    if (!this.isManager(user.roleKey)) {
      throw new ForbiddenException('غير مسموح');
    }
    if (sessionName?.trim()) {
      const res = await this.catchUpSession(sessionName.trim());
      await this.processOutbox();
      return res;
    }
    await this.catchUpAllActiveSessions();
    await this.processOutbox();
    return { ok: true, stats: await this.getSyncStats() };
  }

  // =========================================================================
  // Invoice PDF Generation & WhatsApp Document Sending
  // =========================================================================

  private get pdfHmacSecret(): string {
    return process.env.AUTH_SECRET || 'altayeb_pdf_secret_2026';
  }

  signInvoicePdfToken(invoiceId: number): string {
    return crypto
      .createHmac('sha256', this.pdfHmacSecret)
      .update(`invoice-pdf:${invoiceId}`)
      .digest('hex')
      .slice(0, 32);
  }

  verifyInvoicePdfToken(invoiceId: number, sig?: string): boolean {
    if (!sig) return false;
    const expected = this.signInvoicePdfToken(invoiceId);
    return sig === expected;
  }

  signQuotationPdfToken(quotationId: number): string {
    return crypto
      .createHmac('sha256', this.pdfHmacSecret)
      .update(`quotation-pdf:${quotationId}`)
      .digest('hex')
      .slice(0, 32);
  }

  verifyQuotationPdfToken(quotationId: number, sig?: string): boolean {
    if (!sig) return false;
    return sig === this.signQuotationPdfToken(quotationId);
  }

  private getEmbeddedLogoDataUrl(): string {
    const candidatePaths = [
      path.resolve(process.cwd(), '../frontend/public/logo.png'),
      path.resolve(process.cwd(), 'frontend/public/logo.png'),
    ];
    for (const lp of candidatePaths) {
      if (fs.existsSync(lp)) {
        try {
          return `data:image/png;base64,${fs.readFileSync(lp).toString('base64')}`;
        } catch {
          // ignore
        }
      }
    }
    return '';
  }

  private async renderHtmlToPdfBuffer(
    html: string,
    prefix: string,
  ): Promise<Buffer> {
    const chromeExe = this.findChromeExecutable();
    if (!chromeExe) {
      throw new BadRequestException(
        'لم يتم العثور على Google Chrome أو Edge لتوليد ملف PDF',
      );
    }

    const tmpDir = os.tmpdir();
    const stamp = `${prefix}_${Date.now()}`;
    const htmlPath = path.join(tmpDir, `altayeb_${stamp}.html`);
    const pdfPath = path.join(tmpDir, `altayeb_${stamp}.pdf`);
    fs.writeFileSync(htmlPath, html, 'utf8');

    const execFileAsync = promisify(execFile);
    try {
      await execFileAsync(
        chromeExe,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-pdf-header-footer',
          `--print-to-pdf=${pdfPath}`,
          `file:///${htmlPath.replace(/\\/g, '/')}`,
        ],
        { timeout: 15000, windowsHide: true },
      );
      if (!fs.existsSync(pdfPath)) {
        throw new Error('PDF output file was not created');
      }
      return fs.readFileSync(pdfPath);
    } finally {
      try {
        if (fs.existsSync(htmlPath)) fs.unlinkSync(htmlPath);
      } catch {}
      try {
        if (fs.existsSync(pdfPath)) fs.unlinkSync(pdfPath);
      } catch {}
    }
  }

  private findChromeExecutable(): string | null {
    const candidates =
      process.platform === 'win32'
        ? [
            path.join(
              process.env.LOCALAPPDATA || '',
              'Google',
              'Chrome',
              'Application',
              'chrome.exe',
            ),
            path.join(
              process.env.ProgramFiles || 'C:\\Program Files',
              'Google',
              'Chrome',
              'Application',
              'chrome.exe',
            ),
            path.join(
              process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
              'Google',
              'Chrome',
              'Application',
              'chrome.exe',
            ),
            path.join(
              process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
              'Microsoft',
              'Edge',
              'Application',
              'msedge.exe',
            ),
          ]
        : [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/usr/bin/google-chrome',
            '/usr/bin/chromium',
          ];
    return candidates.find((p) => p && fs.existsSync(p)) || null;
  }

  async generateInvoicePdf(
    invoiceId: number,
  ): Promise<{ buffer: Buffer; invoiceNumber: string }> {
    const invRes = await this.db.query<{
      id: number;
      invoice_number: string;
      public_token: string | null;
      status: string | null;
      invoice_date: string;
      delivery_date: string | null;
      subtotal: string;
      discount_amount: string;
      tax_amount: string;
      delivery_fee: string;
      total_amount: string;
      paid_amount: string;
      remaining_amount: string;
      notes: string | null;
      customer_name: string;
      customer_phone: string;
      customer_gender: string | null;
      company_name: string | null;
      address: string | null;
      sales_name?: string | null;
      sales_code?: string | null;
      sales_phone?: string | null;
    }>(
      `SELECT si.id, si.invoice_number, si.status, si.public_token, si.invoice_date, si.delivery_date,
              si.subtotal, si.discount_amount, si.tax_amount, si.delivery_fee,
              si.total_amount, si.paid_amount, si.remaining_amount, si.notes,
              c.full_name AS customer_name, c.phone AS customer_phone, c.gender AS customer_gender,
              c.company_name, c.address,
              e.full_name AS sales_name, e.employee_code AS sales_code, e.phone AS sales_phone
       FROM sales_invoices si
       JOIN customers c ON c.id = si.customer_id
       LEFT JOIN employees e ON e.id = si.employee_id
       WHERE si.id = $1`,
      [invoiceId],
    );
    const inv = invRes.rows[0];
    if (!inv) {
      throw new BadRequestException('الفاتورة غير موجودة');
    }

    const [itemsRes, companyRes] = await Promise.all([
      this.db.query<{
        item_title: string;
        item_sku: string | null;
        quantity: number;
        unit_price: string;
        line_total: string;
      }>(
        `SELECT item_title, item_sku, quantity, unit_price, line_total
         FROM sales_invoice_items
         WHERE invoice_id = $1
         ORDER BY id ASC`,
        [invoiceId],
      ),
      this.db.query<{
        company_name: string;
        commercial_register: string | null;
        tax_card: string | null;
        address: string | null;
        phone: string | null;
      }>(`SELECT company_name, commercial_register, tax_card, address, phone FROM company_profile LIMIT 1`),
    ]);
    const company = companyRes.rows[0];

    let logoSrc = '';
    const candidatePaths = [
      path.resolve(process.cwd(), '../frontend/public/logo.png'),
      path.resolve(process.cwd(), 'frontend/public/logo.png'),
    ];
    for (const lp of candidatePaths) {
      if (fs.existsSync(lp)) {
        try {
          logoSrc = `data:image/png;base64,${fs.readFileSync(lp).toString('base64')}`;
          break;
        } catch {
          // ignore
        }
      }
    }

    const chromeExe = this.findChromeExecutable();
    if (!chromeExe) {
      throw new BadRequestException(
        'لم يتم العثور على Google Chrome أو Edge لتوليد ملف PDF',
      );
    }

    const esc = (s: unknown) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const fmt = (v: unknown) => {
      const n = Number(v || 0);
      return Number.isInteger(n)
        ? n.toLocaleString('en-US')
        : n.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
    };
    const fmtDate = (d: unknown) => {
      if (!d) return '—';
      const parsed = new Date(d as string | Date);
      if (Number.isNaN(parsed.getTime())) return esc(String(d).slice(0, 10));
      const dd = String(parsed.getDate()).padStart(2, '0');
      const mm = String(parsed.getMonth() + 1).padStart(2, '0');
      const yyyy = parsed.getFullYear();
      return `${dd}-${mm}-${yyyy}`;
    };

    const statusLabelMap: Record<string, string> = {
      draft: 'مسودة',
      confirmed: 'مؤكدة',
      partially_paid: 'مدفوعة جزئياً',
      paid: 'مدفوعة بالكامل',
      cancelled: 'ملغاة',
    };
    const statusLabel =
      statusLabelMap[String(inv.status || 'confirmed')] || 'مؤكدة';

    const frontendPublicUrl = (
      process.env.FRONTEND_PUBLIC_URL ||
      process.env.FRONTEND_URL ||
      'http://localhost:3000'
    ).replace(/\/+$/, '');
    const publicTrackUrl = inv.public_token
      ? `${frontendPublicUrl}/${inv.public_token}`
      : frontendPublicUrl;
    let qrDataUrl = '';
    try {
      qrDataUrl = await QRCode.toDataURL(publicTrackUrl, {
        width: 140,
        margin: 1,
      });
    } catch {
      qrDataUrl = '';
    }

    const formatItemTitle = (rawTitle: string, sku: string | null) => {
      const m = rawTitle.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (!m) {
        return `<div style="font-weight:800;color:#0f172a;font-size:13px">${esc(rawTitle)}</div>${
          sku
            ? `<div style="margin-top:5px"><span class="pill" style="font-family:monospace">كود: ${esc(sku)}</span></div>`
            : ''
        }`;
      }
      const baseName = m[1].trim();
      const parts = m[2]
        .split(/[•|،,]/)
        .map((p) => p.trim())
        .filter(Boolean);
      const nonDimParts = parts.filter((p) => !p.startsWith('المقاس'));
      const dimParts = parts.filter((p) => p.startsWith('المقاس'));

      const row1 = nonDimParts
        .map((p) => `<span class="pill">${esc(p)}</span>`)
        .join('');
      const row2 = [
        ...dimParts.map((p) => `<span class="pill">${esc(p)}</span>`),
        ...(sku
          ? [`<span class="pill" style="font-family:monospace">كود: ${esc(sku)}</span>`]
          : []),
      ].join('');

      return `<div style="font-weight:800;color:#0f172a;font-size:13px">${esc(baseName)}</div>${
        row1 ? `<div style="margin-top:5px">${row1}</div>` : ''
      }${row2 ? `<div style="margin-top:4px">${row2}</div>` : ''}`;
    };

    const rowsHtml = itemsRes.rows
      .map(
        (it, idx) => `
      <tr>
        <td style="text-align:center;width:36px;color:#475569">${idx + 1}</td>
        <td>${formatItemTitle(it.item_title, it.item_sku)}</td>
        <td style="text-align:center;width:65px;font-weight:700">${it.quantity}</td>
        <td style="text-align:center;width:105px;color:#334155">${fmt(it.unit_price)} ج.م</td>
        <td style="text-align:center;width:115px;font-weight:800;color:#0f172a">${fmt(it.line_total)} ج.م</td>
      </tr>`,
      )
      .join('');

    const customerSigLabel =
      inv.customer_gender === 'female'
        ? 'توقيع العميلة بالاستلام'
        : 'توقيع العميل بالاستلام';

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: Tahoma, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12.5px; line-height: 1.55; direction: rtl; background: #ffffff; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 18px; gap: 16px; }
  .brand-wrap { display: flex; align-items: center; gap: 12px; }
  .logo-box { width: 56px; height: 56px; border-radius: 14px; border: 1px solid #e2e8f0; background: #ffffff; padding: 6px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .logo-box img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .brand h1 { margin: 0; font-size: 21px; font-weight: 900; color: #0f172a; }
  .brand p { margin: 2px 0 0; color: #64748b; font-size: 11px; }
  .meta-group { display: flex; align-items: stretch; gap: 10px; }
  .inv-meta { text-align: right; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 10px 14px; min-width: 175px; font-size: 11.5px; color: #334155; }
  .inv-meta .num { font-size: 15px; font-weight: 900; color: #0f172a; margin-bottom: 4px; font-family: monospace; }
  .qr-box { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 8px 10px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .qr-box img { width: 78px; height: 78px; display: block; }
  .qr-box span { font-size: 9.5px; color: #475569; margin-top: 3px; font-weight: 700; }
  .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; margin-bottom: 18px; }
  .card-title { font-size: 12px; font-weight: 800; color: #475569; padding-bottom: 8px; margin-bottom: 10px; border-bottom: 1px solid #e2e8f0; }
  .customer-grid { display: flex; justify-content: space-between; gap: 16px; font-size: 12.5px; }
  table.items { width: 100%; border-collapse: collapse; margin-bottom: 18px; border: 1px solid #cbd5e1; }
  table.items th { background: #f8fafc; color: #0f172a; padding: 10px; text-align: right; font-size: 12px; font-weight: 800; border: 1px solid #cbd5e1; }
  table.items td { border: 1px solid #e2e8f0; padding: 10px; vertical-align: top; }
  .pill { display: inline-block; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 6px; padding: 2px 8px; font-size: 11px; margin-left: 6px; }
  .summary-grid { display: flex; gap: 16px; margin-bottom: 20px; align-items: stretch; }
  .summary-box { flex: 1; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; }
  .tot-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 12.5px; color: #334155; }
  .tot-row.grand { border-top: 1px solid #e2e8f0; margin-top: 6px; padding-top: 8px; font-size: 15.5px; font-weight: 900; color: #0f172a; }
  .sales-bar { padding: 10px 16px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
  .signatures { margin-top: 26px; display: flex; justify-content: space-around; text-align: center; font-size: 12px; color: #334155; }
  .sig-col { width: 200px; }
  .sig-line { margin-top: 32px; border-bottom: 1.5px dashed #94a3b8; }
  .footer { margin-top: 20px; text-align: center; color: #64748b; font-size: 11px; }
</style>
</head>
<body>
  <div class="header">
    <div class="brand-wrap">
      ${logoSrc ? `<div class="logo-box"><img src="${logoSrc}" alt="Logo" /></div>` : ''}
      <div class="brand">
        <h1>${esc(company?.company_name || 'شركة الطيب للأثاث المكتبي')}</h1>
        <p>Altayeb Office Furniture • فاتورة مبيعات رسمية</p>
        ${company?.phone ? `<p>هاتف: <span dir="ltr">${esc(company.phone)}</span></p>` : ''}
      </div>
    </div>
    <div class="meta-group">
      <div class="inv-meta">
        <div class="num">${esc(inv.invoice_number)}</div>
        <div>الحالة: <strong>${statusLabel}</strong></div>
        <div>تاريخ الإصدار: <span dir="ltr">${fmtDate(inv.invoice_date)}</span></div>
        ${inv.delivery_date ? `<div>تاريخ التوصيل: <span dir="ltr">${fmtDate(inv.delivery_date)}</span></div>` : ''}
      </div>
      ${qrDataUrl ? `<div class="qr-box"><img src="${qrDataUrl}" alt="QR" /><span>امسح لمتابعة التوصيل</span></div>` : ''}
    </div>
  </div>

  <div class="card">
    <div class="card-title">بيانات العميل والتوصيل</div>
    <div class="customer-grid">
      <div>
        <div>اسم العميل: <strong>${esc(inv.customer_name)}</strong>${inv.company_name ? ` — ${esc(inv.company_name)}` : ''}</div>
        <div style="margin-top:4px">العنوان: <strong>${esc(inv.address || '—')}</strong></div>
      </div>
      <div>
        <div>رقم الهاتف: <strong dir="ltr">${esc(inv.customer_phone)}</strong></div>
      </div>
    </div>
  </div>

  <table class="items">
    <thead>
      <tr>
        <th style="text-align:center">#</th>
        <th>الصنف والمواصفات</th>
        <th style="text-align:center">الكمية</th>
        <th style="text-align:center">سعر الوحدة</th>
        <th style="text-align:center">الإجمالي</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="summary-grid">
    <div class="summary-box">
      <div style="font-weight:800;color:#0f172a;margin-bottom:6px;font-size:12px">ملاحظات وشروط الفاتورة:</div>
      <div style="color:#475569;font-size:12px">${esc(inv.notes || 'لا توجد ملاحظات إضافية.')}</div>
    </div>
    <div class="summary-box">
      <div class="tot-row"><span>إجمالي البنود:</span><strong>${fmt(inv.subtotal)} ج.م</strong></div>
      ${Number(inv.discount_amount || 0) > 0 ? `<div class="tot-row"><span>الخصم:</span><strong>-${fmt(inv.discount_amount)} ج.م</strong></div>` : ''}
      ${Number(inv.tax_amount || 0) > 0 ? `<div class="tot-row"><span>الضريبة:</span><strong>${fmt(inv.tax_amount)} ج.م</strong></div>` : ''}
      ${Number(inv.delivery_fee || 0) > 0 ? `<div class="tot-row"><span>رسوم التوصيل:</span><strong>${fmt(inv.delivery_fee)} ج.م</strong></div>` : ''}
      <div class="tot-row grand"><span>الإجمالي النهائي:</span><span>${fmt(inv.total_amount)} ج.م</span></div>
      <div class="tot-row"><span>المقدم المدفوع:</span><strong style="color:#0f172a">${fmt(inv.paid_amount)} ج.م</strong></div>
      <div class="tot-row"><span>المتبقي:</span><strong style="color:#0f172a">${fmt(inv.remaining_amount)} ج.م</strong></div>
    </div>
  </div>

  <div class="sales-bar">
    <div>مسؤول المبيعات: <strong>${esc(inv.sales_name || 'قسم المبيعات')}</strong></div>
    ${inv.sales_code ? `<div style="font-family:monospace">الكود: <strong>${esc(inv.sales_code)}</strong></div>` : ''}
  </div>

  <div class="signatures">
    <div class="sig-col">
      <div style="font-weight:800">توقيع مسؤول المبيعات</div>
      <div class="sig-line"></div>
    </div>
    <div class="sig-col">
      <div style="font-weight:800">${customerSigLabel}</div>
      <div class="sig-line"></div>
    </div>
  </div>

  <div class="footer">نتشرف بخدمتكم، ونسعد دائماً بثقتكم في ${esc(company?.company_name || 'شركة الطيب للأثاث المكتبي')}.</div>
</body>
</html>`;

    const buffer = await this.renderHtmlToPdfBuffer(html, `inv_${invoiceId}`);
    return { buffer, invoiceNumber: inv.invoice_number };
  }

  async generateQuotationPdf(
    quotationId: number,
  ): Promise<{ buffer: Buffer; quotationNumber: string }> {
    const qRes = await this.db.query<{
      id: number;
      quotation_number: string;
      status: string;
      quotation_date: string;
      valid_until: string | null;
      subtotal: string;
      discount_amount: string;
      tax_rate: string;
      tax_amount: string;
      delivery_fee: string;
      total_amount: string;
      currency: string | null;
      total_amount_egp: string | null;
      rate_snapshot: string | null;
      notes: string | null;
      customer_name: string;
      customer_phone: string | null;
      customer_address: string | null;
      customer_company: string | null;
      employee_name: string | null;
      employee_phone: string | null;
      employee_code: string | null;
      warehouse_name: string | null;
    }>(
      `SELECT q.id, q.quotation_number, q.status,
              q.quotation_date::text AS quotation_date,
              q.valid_until::text AS valid_until,
              q.subtotal, q.discount_amount, q.tax_rate, q.tax_amount,
              q.delivery_fee, q.total_amount, q.currency, q.total_amount_egp,
              q.rate_snapshot, q.notes,
              c.full_name AS customer_name, c.phone AS customer_phone,
              c.address AS customer_address, c.company_name AS customer_company,
              e.full_name AS employee_name, e.phone AS employee_phone, e.employee_code,
              w.name AS warehouse_name
       FROM quotations q
       JOIN customers c ON c.id = q.customer_id
       LEFT JOIN employees e ON e.id = q.employee_id
       LEFT JOIN warehouses w ON w.id = q.warehouse_id
       WHERE q.id = $1`,
      [quotationId],
    );
    const q = qRes.rows[0];
    if (!q) {
      throw new BadRequestException('عرض السعر غير موجود');
    }

    const [itemsRes, companyRes] = await Promise.all([
      this.db.query<{
        item_title: string;
        item_sku: string | null;
        quantity: number;
        unit_price: string;
        line_total: string;
        is_custom_bundle: boolean;
        variant_color: string | null;
        variant_leather: string | null;
        length_cm: string | null;
        width_cm: string | null;
        height_cm: string | null;
      }>(
        `SELECT qi.item_title, qi.item_sku, qi.quantity, qi.unit_price, qi.line_total,
                qi.is_custom_bundle,
                pv.color AS variant_color,
                pv.leather_color AS variant_leather,
                pv.length_cm::text, pv.width_cm::text, pv.height_cm::text
         FROM quotation_items qi
         LEFT JOIN product_variants pv ON pv.id = qi.variant_id
         WHERE qi.quotation_id = $1
         ORDER BY qi.id ASC`,
        [quotationId],
      ),
      this.db.query<{
        company_name: string;
        phone: string | null;
      }>(`SELECT company_name, phone FROM company_profile LIMIT 1`),
    ]);

    const company = companyRes.rows[0];
    const logoSrc = this.getEmbeddedLogoDataUrl();
    const esc = (s: unknown) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const fmt = (v: unknown) => {
      const n = Number(v || 0);
      return Number.isInteger(n)
        ? n.toLocaleString('en-US')
        : n.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
    };

    const statusMap: Record<string, string> = {
      draft: 'مسودة',
      sent: 'مرسل للعميل',
      approved: 'موافق عليه',
      rejected: 'مرفوض',
      converted: 'تم التحويل لفاتورة',
      expired: 'منتهي الصلاحية',
    };
    const stLabel = statusMap[q.status] || q.status;
    const isUsd = q.currency === 'USD';
    const currSym = isUsd ? '$' : 'ج.م';

    const rowsHtml = itemsRes.rows
      .map((it, idx) => {
        const dim =
          it.length_cm && it.width_cm && it.height_cm
            ? `${it.length_cm}×${it.width_cm}×${it.height_cm} سم`
            : '';
        const pills = [
          it.variant_color ? `<span class="pill">اللون: ${esc(it.variant_color)}</span>` : '',
          it.variant_leather ? `<span class="pill">الجلد: ${esc(it.variant_leather)}</span>` : '',
          dim ? `<span class="pill">المقاس: ${esc(dim)}</span>` : '',
        ]
          .filter(Boolean)
          .join('');
        return `
      <tr>
        <td style="text-align:center;width:36px;color:#64748b;font-weight:700">${idx + 1}</td>
        <td>
          <div style="font-weight:900;color:#0f172a;font-size:13px">
            ${esc(it.item_title)}
            ${it.is_custom_bundle ? '<span class="badge-custom">طقم مخصص</span>' : ''}
          </div>
          ${it.item_sku ? `<div style="font-size:11px;font-family:monospace;color:#64748b;margin-top:3px">كود: ${esc(it.item_sku)}</div>` : ''}
          ${pills ? `<div style="margin-top:5px">${pills}</div>` : ''}
        </td>
        <td style="text-align:center;width:65px;font-weight:700">${it.quantity}</td>
        <td style="text-align:center;width:105px">${fmt(it.unit_price)} ج.م</td>
        <td style="text-align:left;width:115px;font-weight:900">${fmt(it.line_total)} ج.م</td>
      </tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: Tahoma, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12.5px; line-height: 1.55; direction: rtl; background: #ffffff; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 18px; gap: 16px; }
  .brand-wrap { display: flex; align-items: center; gap: 12px; }
  .logo-box { width: 52px; height: 52px; border-radius: 14px; border: 1px solid #e2e8f0; background: #ffffff; padding: 5px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .logo-box img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .brand h1 { margin: 0; font-size: 20px; font-weight: 900; color: #0f172a; }
  .brand p { margin: 2px 0 0; color: #64748b; font-size: 11px; }
  .q-meta { text-align: left; }
  .q-badge { display: inline-block; padding: 4px 10px; border-radius: 8px; background: #0f172a; color: #fbbf24; font-size: 11px; font-weight: 900; margin-bottom: 4px; }
  .q-num { font-family: monospace; font-size: 17px; font-weight: 900; color: #0f172a; }
  .q-status { display: inline-block; margin-top: 4px; padding: 2px 10px; border-radius: 999px; background: #e2e8f0; color: #0f172a; font-size: 11px; font-weight: 700; }
  .info-grid { display: flex; justify-content: space-between; gap: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; margin-bottom: 18px; font-size: 12px; }
  table.items { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  table.items th { background: #0f172a; color: #ffffff; padding: 10px 12px; text-align: right; font-size: 12px; font-weight: 800; }
  table.items td { border-bottom: 1px solid #e2e8f0; padding: 10px 12px; vertical-align: top; }
  .pill { display: inline-block; background: #f1f5f9; color: #334155; border-radius: 6px; padding: 2px 8px; font-size: 11px; margin-left: 6px; }
  .badge-custom { display: inline-block; background: #fef3c7; color: #92400e; border-radius: 6px; padding: 1px 6px; font-size: 10px; margin-right: 6px; }
  .summary-grid { display: flex; gap: 16px; padding-top: 14px; border-top: 1px solid #e2e8f0; }
  .summary-box { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; font-size: 12px; }
  .tot-row { display: flex; justify-content: space-between; padding: 4px 0; }
  .tot-row.grand { border-top: 1px solid #cbd5e1; margin-top: 6px; padding-top: 8px; font-size: 15px; font-weight: 900; color: #0f172a; }
  .footer { margin-top: 22px; text-align: center; color: #64748b; font-size: 11px; }
</style>
</head>
<body>
  <div class="header">
    <div class="brand-wrap">
      ${logoSrc ? `<div class="logo-box"><img src="${logoSrc}" alt="Logo" /></div>` : ''}
      <div class="brand">
        <h1>${esc(company?.company_name || 'شركة الطيب للأثاث المكتبي')}</h1>
        <p>Altayeb Office Furniture — عرض سعر رسمي</p>
        ${company?.phone ? `<p>هاتف: <span dir="ltr">${esc(company.phone)}</span></p>` : ''}
      </div>
    </div>
    <div class="q-meta">
      <div class="q-badge">عرض سعر (QUOTATION)</div>
      <div class="q-num">${esc(q.quotation_number)}</div>
      <div style="font-size:11.5px;color:#475569">التاريخ: <span dir="ltr">${esc(q.quotation_date.slice(0, 10))}</span></div>
      ${q.valid_until ? `<div style="font-size:11.5px;color:#b45309;font-weight:700">صالح حتى: <span dir="ltr">${esc(q.valid_until.slice(0, 10))}</span></div>` : ''}
      <div class="q-status">${esc(stLabel)}</div>
    </div>
  </div>

  <div class="info-grid">
    <div>
      <div style="font-weight:900;color:#64748b;font-size:11px;margin-bottom:3px">بيانات العميل</div>
      <div style="font-size:14px;font-weight:900">${esc(q.customer_name)}</div>
      ${q.customer_company ? `<div>الشركة: ${esc(q.customer_company)}</div>` : ''}
      ${q.customer_phone ? `<div>الهاتف: <span dir="ltr">${esc(q.customer_phone)}</span></div>` : ''}
      ${q.customer_address ? `<div>العنوان: ${esc(q.customer_address)}</div>` : ''}
    </div>
    <div style="text-align:left">
      <div style="font-weight:900;color:#64748b;font-size:11px;margin-bottom:3px">مسؤول المبيعات</div>
      <div style="font-size:13.5px;font-weight:800">${esc(q.employee_name || '—')}</div>
      ${q.employee_phone ? `<div>هاتف: <span dir="ltr">${esc(q.employee_phone)}</span></div>` : ''}
      ${q.warehouse_name ? `<div>المخزن المرجعي: ${esc(q.warehouse_name)}</div>` : ''}
    </div>
  </div>

  <table class="items">
    <thead>
      <tr>
        <th>#</th>
        <th>الصنف / الطقم والمواصفات</th>
        <th style="text-align:center">الكمية</th>
        <th style="text-align:center">سعر الوحدة</th>
        <th style="text-align:left">الإجمالي</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="summary-grid">
    <div class="summary-box">
      <div style="font-weight:900;color:#334155;margin-bottom:6px">ملاحظات وشروط العرض</div>
      <div style="color:#475569;white-space:pre-line">${esc(q.notes || 'الأسعار شاملة المواصفات الموضحة أعلاه، ويخضع العرض للصلاحية المحددة.')}</div>
    </div>
    <div class="summary-box">
      <div class="tot-row"><span>إجمالي البنود:</span><strong>${fmt(q.subtotal)} ج.م</strong></div>
      ${Number(q.discount_amount || 0) > 0 ? `<div class="tot-row" style="color:#be123c"><span>الخصم:</span><strong>- ${fmt(q.discount_amount)} ج.م</strong></div>` : ''}
      ${Number(q.tax_amount || 0) > 0 ? `<div class="tot-row"><span>الضريبة (${esc(q.tax_rate)}%):</span><strong>+ ${fmt(q.tax_amount)} ج.م</strong></div>` : ''}
      ${Number(q.delivery_fee || 0) > 0 ? `<div class="tot-row"><span>التوصيل والشحن:</span><strong>+ ${fmt(q.delivery_fee)} ج.م</strong></div>` : ''}
      <div class="tot-row grand">
        <span>إجمالي عرض السعر:</span>
        <span>${fmt(q.total_amount)} ${currSym}</span>
      </div>
      ${isUsd && q.total_amount_egp ? `<div style="text-align:left;font-size:11px;color:#64748b">≈ ${fmt(q.total_amount_egp)} ج.م</div>` : ''}
    </div>
  </div>

  <div class="footer">نتشرف بخدمتكم، ونسعد دائماً بثقتكم في ${esc(company?.company_name || 'شركة الطيب للأثاث المكتبي')}.</div>
</body>
</html>`;

    const buffer = await this.renderHtmlToPdfBuffer(html, `quot_${quotationId}`);
    return { buffer, quotationNumber: q.quotation_number };
  }

  async sendQuotationPdf(
    user: TokenPayload,
    dto: {
      quotationId: number;
      phone: string;
      caption?: string;
      employeeId?: number;
    },
  ) {
    const qRes = await this.db.query<{
      id: number;
      quotation_number: string;
      total_amount: string;
      currency: string | null;
      valid_until: string | null;
    }>(
      `SELECT id, quotation_number, total_amount, currency, valid_until::text AS valid_until
       FROM quotations WHERE id = $1`,
      [dto.quotationId],
    );
    const q = qRes.rows[0];
    if (!q) {
      throw new BadRequestException('عرض السعر غير موجود');
    }

    const sig = this.signQuotationPdfToken(q.id);
    const backendPublic = (
      process.env.PUBLIC_BACKEND_URL || 'http://host.docker.internal:3001'
    ).replace(/\/+$/, '');
    const wahaPdfUrl = `${backendPublic}/api/whatsapp/quotations/${q.id}/pdf?sig=${sig}`;
    const browserPdfUrl = `/api/whatsapp/quotations/${q.id}/pdf?sig=${sig}`;

    const empId =
      dto.employeeId && this.isManager(user.roleKey) ? dto.employeeId : user.sub;
    const session = await this.ensureSessionRow(empId);
    let chatId = this.toWahaChatId(dto.phone);
    const remotePhone = this.normalizePhone(chatId);

    if (!chatId.endsWith('@lid')) {
      const checkRes = await this.wahaFetch<{ chatId?: string }>(
        `/api/contacts/check-exists?phone=${encodeURIComponent(
          remotePhone,
        )}&session=${encodeURIComponent(session.session_name)}`,
      );
      if (checkRes.ok && checkRes.data?.chatId) {
        chatId = checkRes.data.chatId;
      }
    }

    const curr = q.currency === 'USD' ? '$' : 'ج.م';
    const defaultCaption = `📋 *عرض سعر رقم: ${q.quotation_number}*\nالإجمالي: ${Number(q.total_amount).toLocaleString('en-US')} ${curr}${
      q.valid_until ? `\nصالح حتى: ${q.valid_until.slice(0, 10)}` : ''
    }\n\nشركة الطيب للأثاث المكتبي`;
    const caption =
      dto.caption !== undefined ? dto.caption.trim() : defaultCaption;

    const wahaRes = await this.wahaFetch<{ id?: unknown }>('/api/sendFile', {
      method: 'POST',
      body: JSON.stringify({
        session: session.session_name,
        chatId,
        file: {
          mimetype: 'application/pdf',
          filename: `Quotation-${q.quotation_number}.pdf`,
          url: wahaPdfUrl,
        },
        caption,
      }),
    });

    if (!wahaRes.ok) {
      throw new BadRequestException(
        `فشل إرسال ملف عرض السعر PDF عبر WAHA (${wahaRes.status || 'غير متصل'})`,
      );
    }

    const wahaMsgId =
      typeof wahaRes.data?.id === 'string' ? wahaRes.data.id : null;
    const matchedCustomer = await this.matchCustomerByPhone(remotePhone);
    const customerId = matchedCustomer?.id ?? null;

    const insertRes = await this.db.query<WhatsAppMessageRow>(
      `INSERT INTO whatsapp_messages (
         session_id, employee_id, customer_id, remote_phone, remote_jid,
         direction, message_type, body, media_url, waha_message_id, status
       ) VALUES ($1, $2, $3, $4, $5, 'outbound', 'document', $6, $7, $8, 'sent')
       RETURNING *`,
      [
        session.id,
        empId,
        customerId,
        remotePhone,
        chatId,
        caption,
        browserPdfUrl,
        wahaMsgId,
      ],
    );

    return { ok: true, message: insertRes.rows[0], pdfUrl: browserPdfUrl };
  }

  async sendInvoicePdf(
    user: TokenPayload,
    dto: {
      invoiceId: number;
      phone: string;
      caption?: string;
      employeeId?: number;
    },
  ) {
    const invRes = await this.db.query<{
      id: number;
      invoice_number: string;
      public_token: string | null;
      total_amount: string;
      paid_amount: string;
      remaining_amount: string;
    }>(
      `SELECT id, invoice_number, public_token, total_amount, paid_amount, remaining_amount
       FROM sales_invoices WHERE id = $1`,
      [dto.invoiceId],
    );
    const inv = invRes.rows[0];
    if (!inv) {
      throw new BadRequestException('الفاتورة غير موجودة');
    }

    const sig = this.signInvoicePdfToken(inv.id);
    const backendPublic = (
      process.env.PUBLIC_BACKEND_URL || 'http://host.docker.internal:3001'
    ).replace(/\/+$/, '');
    const wahaPdfUrl = `${backendPublic}/api/whatsapp/invoices/${inv.id}/pdf?sig=${sig}`;
    const browserPdfUrl = `/api/whatsapp/invoices/${inv.id}/pdf?sig=${sig}`;

    const empId =
      dto.employeeId && this.isManager(user.roleKey) ? dto.employeeId : user.sub;
    const session = await this.ensureSessionRow(empId);
    let chatId = this.toWahaChatId(dto.phone);
    const remotePhone = this.normalizePhone(chatId);

    if (!chatId.endsWith('@lid')) {
      const checkRes = await this.wahaFetch<{ chatId?: string }>(
        `/api/contacts/check-exists?phone=${encodeURIComponent(
          remotePhone,
        )}&session=${encodeURIComponent(session.session_name)}`,
      );
      if (checkRes.ok && checkRes.data?.chatId) {
        chatId = checkRes.data.chatId;
      }
    }

    const caption =
      dto.caption !== undefined
        ? dto.caption.trim()
        : `فاتورة رقم ${inv.invoice_number}`;
    const wahaRes = await this.wahaFetch<{ id?: unknown }>('/api/sendFile', {
      method: 'POST',
      body: JSON.stringify({
        session: session.session_name,
        chatId,
        file: {
          url: wahaPdfUrl,
          mimetype: 'application/pdf',
          filename: `Invoice-${inv.invoice_number}.pdf`,
        },
        caption,
      }),
    });

    if (!wahaRes.ok) {
      throw new BadRequestException(
        `فشل إرسال ملف الفاتورة PDF عبر WAHA (${wahaRes.status || 'غير متصل'})`,
      );
    }

    const matchedCustomer = await this.matchCustomerByPhone(remotePhone);
    const wahaMsgId = this.extractWahaMessageId(wahaRes.data?.id);
    const inserted = await this.db.query<WhatsAppMessageRow>(
      `INSERT INTO whatsapp_messages (
         employee_id, session_name, waha_message_id, chat_id, remote_jid, remote_phone,
         remote_name, customer_id, direction, message_type, body, media_url, status, sent_at
       )
       VALUES ($1, $2, $3, $4, $4, $5, $6, $7, 'outbound', 'document', $8, $9, 'sent', NOW())
       RETURNING *`,
      [
        empId,
        session.session_name,
        wahaMsgId,
        chatId,
        remotePhone,
        matchedCustomer?.name ?? null,
        matchedCustomer?.id ?? null,
        caption,
        browserPdfUrl,
      ],
    );

    const msgRow = inserted.rows[0];
    this.events.emit('wa_update', {
      employeeId: empId,
      sessionName: session.session_name,
      remotePhone,
      direction: 'outbound',
    });

    return msgRow;
  }

  // =========================================================================
  // Saved Quick Replies (Per-Employee + Shared)
  // =========================================================================

  async listQuickReplies(user: TokenPayload) {
    const res = await this.db.query<{
      id: number;
      employee_id: number | null;
      title: string;
      content: string;
      is_shared: boolean;
      created_at: string;
    }>(
      `SELECT id, employee_id, title, content, is_shared, created_at
       FROM whatsapp_quick_replies
       WHERE employee_id = $1 OR is_shared = TRUE
       ORDER BY id DESC`,
      [user.sub],
    );
    return res.rows;
  }

  async createQuickReply(
    user: TokenPayload,
    dto: { title: string; content: string; isShared?: boolean },
  ) {
    const title = String(dto.title || '').trim();
    const content = String(dto.content || '').trim();
    if (!title || !content) {
      throw new BadRequestException('عنوان الرسالة ومحتواها مطلوبان');
    }
    const isShared = Boolean(dto.isShared && this.isManager(user.roleKey));
    const ins = await this.db.query(
      `INSERT INTO whatsapp_quick_replies (employee_id, title, content, is_shared)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [user.sub, title, content, isShared],
    );
    return ins.rows[0];
  }

  async deleteQuickReply(user: TokenPayload, id: number) {
    const res = await this.db.query(
      `DELETE FROM whatsapp_quick_replies
       WHERE id = $1 AND (employee_id = $2 OR $3 = TRUE)`,
      [id, user.sub, user.roleKey === 'gm'],
    );
    return { ok: true, deleted: (res.rowCount ?? 0) > 0 };
  }
}
