import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type RoleKey, type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

export type NotificationCategory =
  | 'sales'
  | 'invoices'
  | 'delivery'
  | 'customers'
  | 'inventory'
  | 'hr'
  | 'feedback'
  | 'system';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface NotificationItem {
  id: number;
  recipientId: number;
  actorId: number | null;
  actorName: string | null;
  type: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  message: string;
  actionUrl: string | null;
  entityType: string | null;
  entityId: number | null;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  isArchived: boolean;
  isPinned: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  employeeId: number;
  enableSales: boolean;
  enableInvoices: boolean;
  enableDelivery: boolean;
  enableCustomers: boolean;
  enableInventory: boolean;
  enableHr: boolean;
  enableFeedback: boolean;
  enableSystem: boolean;
  soundEnabled: boolean;
  onlyHighPriority: boolean;
}

export interface DispatchNotificationInput {
  recipientIds?: number[];
  roleKeys?: RoleKey[];
  permissionFlag?:
    | 'can_manage_employees'
    | 'can_manage_customers'
    | 'can_view_all_customers'
    | 'can_transfer_customers'
    | 'can_view_inventory'
    | 'can_manage_stock'
    | 'can_manage_evaluations'
    | 'can_view_system_status';
  showroomId?: number | null;
  excludeActorId?: number | null;
  actorId?: number | null;
  actorName?: string | null;
  type: string;
  category: NotificationCategory;
  priority?: NotificationPriority;
  title: string;
  message: string;
  actionUrl?: string | null;
  entityType?: string | null;
  entityId?: number | null;
  metadata?: Record<string, unknown>;
  dedupeHours?: number;
}

interface NotificationRow {
  id: number;
  recipient_id: number;
  actor_id: number | null;
  actor_name: string | null;
  type: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  message: string;
  action_url: string | null;
  entity_type: string | null;
  entity_id: number | null;
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_at: Date | null;
  is_archived: boolean;
  is_pinned: boolean;
  created_at: Date;
}

const CATEGORY_PREF_COLUMN: Record<NotificationCategory, string> = {
  sales: 'enable_sales',
  invoices: 'enable_invoices',
  delivery: 'enable_delivery',
  customers: 'enable_customers',
  inventory: 'enable_inventory',
  hr: 'enable_hr',
  feedback: 'enable_feedback',
  system: 'enable_system',
};

const ROLE_ALLOWED_CATEGORIES: Record<RoleKey, NotificationCategory[]> = {
  gm: [
    'invoices',
    'delivery',
    'customers',
    'sales',
    'inventory',
    'feedback',
    'hr',
    'system',
  ],
  sales_manager: [
    'invoices',
    'delivery',
    'customers',
    'sales',
    'feedback',
    'inventory',
    'hr',
    'system',
  ],
  sales: ['invoices', 'delivery', 'customers', 'sales', 'feedback', 'hr', 'system'],
  production: ['inventory', 'delivery', 'hr', 'system'],
  hr: ['hr', 'feedback', 'system'],
  marketing_manager: ['customers', 'feedback', 'sales', 'hr', 'system'],
  marketing: ['customers', 'feedback', 'hr', 'system'],
};

@Injectable()
export class NotificationsService {
  constructor(private readonly db: DatabaseService) {}

  private mapRow(row: NotificationRow): NotificationItem {
    return {
      id: row.id,
      recipientId: row.recipient_id,
      actorId: row.actor_id,
      actorName: row.actor_name,
      type: row.type,
      category: row.category,
      priority: row.priority,
      title: row.title,
      message: row.message,
      actionUrl: row.action_url,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata || {},
      isRead: row.is_read,
      readAt: row.read_at ? row.read_at.toISOString() : null,
      isArchived: row.is_archived,
      isPinned: row.is_pinned,
      createdAt: row.created_at.toISOString(),
    };
  }

  getAllowedCategories(roleKey: RoleKey): NotificationCategory[] {
    return ROLE_ALLOWED_CATEGORIES[roleKey] || ['system', 'hr'];
  }

  async dispatch(input: DispatchNotificationInput): Promise<number> {
    const priority: NotificationPriority = input.priority || 'normal';
    const recipientSet = new Set<number>(input.recipientIds || []);

    if (input.roleKeys && input.roleKeys.length > 0) {
      const params: unknown[] = [input.roleKeys];
      let showroomClause = '';
      if (input.showroomId) {
        params.push(input.showroomId);
        showroomClause = ` AND showroom_id = $${params.length}`;
      }
      const res = await this.db.query<{ id: number }>(
        `SELECT id FROM employees WHERE role_key = ANY($1::text[])${showroomClause}`,
        params,
      );
      for (const r of res.rows) recipientSet.add(r.id);
    }

    if (input.permissionFlag) {
      const allowedFlags = new Set([
        'can_manage_employees',
        'can_manage_customers',
        'can_view_all_customers',
        'can_transfer_customers',
        'can_view_inventory',
        'can_manage_stock',
        'can_manage_evaluations',
        'can_view_system_status',
      ]);
      if (allowedFlags.has(input.permissionFlag)) {
        const res = await this.db.query<{ id: number }>(
          `SELECT e.id
           FROM employees e
           JOIN job_roles jr ON jr.role_key = e.role_key
           WHERE jr.${input.permissionFlag} = TRUE`,
        );
        for (const r of res.rows) recipientSet.add(r.id);
      }
    }

    if (
      !input.recipientIds &&
      (!input.roleKeys || input.roleKeys.length === 0) &&
      !input.permissionFlag &&
      input.showroomId
    ) {
      const res = await this.db.query<{ id: number }>(
        `SELECT id FROM employees WHERE showroom_id = $1`,
        [input.showroomId],
      );
      for (const r of res.rows) recipientSet.add(r.id);
    }

    if (input.excludeActorId) {
      recipientSet.delete(input.excludeActorId);
    }

    const candidates = Array.from(recipientSet).filter(
      (id) => Number.isInteger(id) && id > 0,
    );
    if (candidates.length === 0) return 0;

    // Respect per-user notification preferences (unless urgent system alert)
    const prefCol = CATEGORY_PREF_COLUMN[input.category] || 'enable_system';
    const prefRes = await this.db.query<{
      employee_id: number;
      cat_enabled: boolean;
      only_high_priority: boolean;
    }>(
      `SELECT employee_id, ${prefCol} AS cat_enabled, only_high_priority
       FROM notification_preferences
       WHERE employee_id = ANY($1::int[])`,
      [candidates],
    );

    const prefMap = new Map(prefRes.rows.map((p) => [p.employee_id, p]));
    const filteredRecipients = candidates.filter((empId) => {
      if (priority === 'urgent') return true;
      const pref = prefMap.get(empId);
      if (!pref) return true;
      if (!pref.cat_enabled) return false;
      if (pref.only_high_priority && priority !== 'high') return false;
      return true;
    });

    if (filteredRecipients.length === 0) return 0;

    // Optional deduplication for alerts like low_stock
    let finalRecipients = filteredRecipients;
    if (input.dedupeHours && input.dedupeHours > 0 && input.entityId) {
      const recentRes = await this.db.query<{ recipient_id: number }>(
        `SELECT recipient_id
         FROM notifications
         WHERE recipient_id = ANY($1::int[])
           AND type = $2
           AND entity_id = $3
           AND is_read = FALSE
           AND created_at >= NOW() - ($4::text || ' hours')::interval`,
        [filteredRecipients, input.type, input.entityId, String(input.dedupeHours)],
      );
      const recentlyNotified = new Set(recentRes.rows.map((r) => r.recipient_id));
      finalRecipients = filteredRecipients.filter((id) => !recentlyNotified.has(id));
    }

    if (finalRecipients.length === 0) return 0;

    await this.db.query(
      `INSERT INTO notifications (
         recipient_id, actor_id, actor_name, type, category, priority,
         title, message, action_url, entity_type, entity_id, metadata
       )
       SELECT
         u_id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb
       FROM UNNEST($1::int[]) AS u_id`,
      [
        finalRecipients,
        input.actorId ?? null,
        input.actorName ?? null,
        input.type,
        input.category,
        priority,
        input.title,
        input.message,
        input.actionUrl ?? null,
        input.entityType ?? null,
        input.entityId ?? null,
        JSON.stringify(input.metadata || {}),
      ],
    );

    return finalRecipients.length;
  }

  async safeDispatch(input: DispatchNotificationInput): Promise<void> {
    try {
      await this.dispatch(input);
    } catch (err) {
      // Notifications must never break primary business transactions
      console.error('[NotificationsService] dispatch failed:', err);
    }
  }

  async getUnreadSummary(user: TokenPayload) {
    const [countsRes, latestRes] = await Promise.all([
      this.db.query<{
        unread_count: string;
        urgent_count: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE is_read = FALSE AND is_archived = FALSE)::text AS unread_count,
           COUNT(*) FILTER (WHERE is_read = FALSE AND is_archived = FALSE AND priority IN ('high', 'urgent'))::text AS urgent_count
         FROM notifications
         WHERE recipient_id = $1`,
        [user.sub],
      ),
      this.db.query<NotificationRow>(
        `SELECT *
         FROM notifications
         WHERE recipient_id = $1 AND is_archived = FALSE
         ORDER BY is_pinned DESC, is_read ASC, created_at DESC
         LIMIT 8`,
        [user.sub],
      ),
    ]);

    return {
      unreadCount: Number(countsRes.rows[0]?.unread_count || 0),
      urgentCount: Number(countsRes.rows[0]?.urgent_count || 0),
      latest: latestRes.rows.map((r) => this.mapRow(r)),
      allowedCategories: this.getAllowedCategories(user.roleKey),
    };
  }

  async listForUser(
    user: TokenPayload,
    filters: {
      category?: string;
      status?: string;
      priority?: string;
      q?: string;
      limit?: number;
      offset?: number;
    },
  ) {
    const conditions: string[] = ['recipient_id = $1'];
    const params: unknown[] = [user.sub];

    const status = filters.status || 'active';
    if (status === 'unread') {
      conditions.push('is_archived = FALSE AND is_read = FALSE');
    } else if (status === 'read') {
      conditions.push('is_archived = FALSE AND is_read = TRUE');
    } else if (status === 'archived') {
      conditions.push('is_archived = TRUE');
    } else if (status === 'pinned') {
      conditions.push('is_archived = FALSE AND is_pinned = TRUE');
    } else {
      conditions.push('is_archived = FALSE');
    }

    if (filters.category && filters.category !== 'all') {
      params.push(filters.category);
      conditions.push(`category = $${params.length}`);
    }

    if (filters.priority && filters.priority !== 'all') {
      params.push(filters.priority);
      conditions.push(`priority = $${params.length}`);
    }

    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(title ILIKE $${params.length} OR message ILIKE $${params.length} OR COALESCE(actor_name, '') ILIKE $${params.length})`,
      );
    }

    const whereClause = conditions.join(' AND ');
    const limit = Math.min(Math.max(Number(filters.limit || 40), 1), 100);
    const offset = Math.max(Number(filters.offset || 0), 0);

    const [itemsRes, totalRes, statsRes, catRes] = await Promise.all([
      this.db.query<NotificationRow>(
        `SELECT *
         FROM notifications
         WHERE ${whereClause}
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      this.db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM notifications WHERE ${whereClause}`,
        params,
      ),
      this.db.query<{
        total_active: string;
        unread_count: string;
        urgent_count: string;
        pinned_count: string;
        archived_count: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE is_archived = FALSE)::text AS total_active,
           COUNT(*) FILTER (WHERE is_archived = FALSE AND is_read = FALSE)::text AS unread_count,
           COUNT(*) FILTER (WHERE is_archived = FALSE AND is_read = FALSE AND priority IN ('high', 'urgent'))::text AS urgent_count,
           COUNT(*) FILTER (WHERE is_archived = FALSE AND is_pinned = TRUE)::text AS pinned_count,
           COUNT(*) FILTER (WHERE is_archived = TRUE)::text AS archived_count
         FROM notifications
         WHERE recipient_id = $1`,
        [user.sub],
      ),
      this.db.query<{ category: NotificationCategory; unread: string; total: string }>(
        `SELECT
           category,
           COUNT(*) FILTER (WHERE is_read = FALSE)::text AS unread,
           COUNT(*)::text AS total
         FROM notifications
         WHERE recipient_id = $1 AND is_archived = FALSE
         GROUP BY category`,
        [user.sub],
      ),
    ]);

    const categoryCounts: Record<string, { unread: number; total: number }> = {};
    for (const row of catRes.rows) {
      categoryCounts[row.category] = {
        unread: Number(row.unread),
        total: Number(row.total),
      };
    }

    const stats = statsRes.rows[0];
    return {
      items: itemsRes.rows.map((r) => this.mapRow(r)),
      total: Number(totalRes.rows[0]?.count || 0),
      stats: {
        totalActive: Number(stats?.total_active || 0),
        unreadCount: Number(stats?.unread_count || 0),
        urgentCount: Number(stats?.urgent_count || 0),
        pinnedCount: Number(stats?.pinned_count || 0),
        archivedCount: Number(stats?.archived_count || 0),
      },
      categoryCounts,
      allowedCategories: this.getAllowedCategories(user.roleKey),
    };
  }

  async setReadState(
    id: number,
    user: TokenPayload,
    isRead = true,
  ): Promise<NotificationItem> {
    const res = await this.db.query<NotificationRow>(
      `UPDATE notifications
       SET is_read = $3,
           read_at = CASE WHEN $3 THEN NOW() ELSE NULL END
       WHERE id = $1 AND recipient_id = $2
       RETURNING *`,
      [id, user.sub, isRead],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('الإشعار غير موجود');
    }
    return this.mapRow(res.rows[0]);
  }

  async setPinnedState(
    id: number,
    user: TokenPayload,
    isPinned: boolean,
  ): Promise<NotificationItem> {
    const res = await this.db.query<NotificationRow>(
      `UPDATE notifications
       SET is_pinned = $3
       WHERE id = $1 AND recipient_id = $2
       RETURNING *`,
      [id, user.sub, isPinned],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('الإشعار غير موجود');
    }
    return this.mapRow(res.rows[0]);
  }

  async setArchivedState(
    id: number,
    user: TokenPayload,
    isArchived: boolean,
  ): Promise<NotificationItem> {
    const res = await this.db.query<NotificationRow>(
      `UPDATE notifications
       SET is_archived = $3,
           is_read = CASE WHEN $3 THEN TRUE ELSE is_read END,
           read_at = CASE WHEN $3 AND read_at IS NULL THEN NOW() ELSE read_at END
       WHERE id = $1 AND recipient_id = $2
       RETURNING *`,
      [id, user.sub, isArchived],
    );
    if (res.rows.length === 0) {
      throw new NotFoundException('الإشعار غير موجود');
    }
    return this.mapRow(res.rows[0]);
  }

  async markAllRead(user: TokenPayload, category?: string) {
    const params: unknown[] = [user.sub];
    let catClause = '';
    if (category && category !== 'all') {
      params.push(category);
      catClause = ` AND category = $2`;
    }
    const res = await this.db.query(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW()
       WHERE recipient_id = $1 AND is_read = FALSE${catClause}`,
      params,
    );
    return { updated: res.rowCount || 0 };
  }

  async deleteOne(id: number, user: TokenPayload) {
    const res = await this.db.query(
      `DELETE FROM notifications WHERE id = $1 AND recipient_id = $2`,
      [id, user.sub],
    );
    if ((res.rowCount || 0) === 0) {
      throw new NotFoundException('الإشعار غير موجود');
    }
    return { deleted: true };
  }

  async clearRead(user: TokenPayload) {
    const res = await this.db.query(
      `DELETE FROM notifications
       WHERE recipient_id = $1 AND (is_read = TRUE OR is_archived = TRUE) AND is_pinned = FALSE`,
      [user.sub],
    );
    return { deleted: res.rowCount || 0 };
  }

  async getPreferences(user: TokenPayload): Promise<NotificationPreferences> {
    await this.db.query(
      `INSERT INTO notification_preferences (employee_id)
       VALUES ($1)
       ON CONFLICT (employee_id) DO NOTHING`,
      [user.sub],
    );

    const res = await this.db.query<{
      employee_id: number;
      enable_sales: boolean;
      enable_invoices: boolean;
      enable_delivery: boolean;
      enable_customers: boolean;
      enable_inventory: boolean;
      enable_hr: boolean;
      enable_feedback: boolean;
      enable_system: boolean;
      sound_enabled: boolean;
      only_high_priority: boolean;
    }>(`SELECT * FROM notification_preferences WHERE employee_id = $1`, [user.sub]);

    const row = res.rows[0];
    return {
      employeeId: row.employee_id,
      enableSales: row.enable_sales,
      enableInvoices: row.enable_invoices,
      enableDelivery: row.enable_delivery,
      enableCustomers: row.enable_customers,
      enableInventory: row.enable_inventory,
      enableHr: row.enable_hr,
      enableFeedback: row.enable_feedback,
      enableSystem: row.enable_system,
      soundEnabled: row.sound_enabled,
      onlyHighPriority: row.only_high_priority,
    };
  }

  async updatePreferences(
    user: TokenPayload,
    dto: Partial<Omit<NotificationPreferences, 'employeeId'>>,
  ): Promise<NotificationPreferences> {
    const current = await this.getPreferences(user);
    const next = {
      enableSales: dto.enableSales ?? current.enableSales,
      enableInvoices: dto.enableInvoices ?? current.enableInvoices,
      enableDelivery: dto.enableDelivery ?? current.enableDelivery,
      enableCustomers: dto.enableCustomers ?? current.enableCustomers,
      enableInventory: dto.enableInventory ?? current.enableInventory,
      enableHr: dto.enableHr ?? current.enableHr,
      enableFeedback: dto.enableFeedback ?? current.enableFeedback,
      enableSystem: dto.enableSystem ?? current.enableSystem,
      soundEnabled: dto.soundEnabled ?? current.soundEnabled,
      onlyHighPriority: dto.onlyHighPriority ?? current.onlyHighPriority,
    };

    await this.db.query(
      `UPDATE notification_preferences
       SET enable_sales = $2,
           enable_invoices = $3,
           enable_delivery = $4,
           enable_customers = $5,
           enable_inventory = $6,
           enable_hr = $7,
           enable_feedback = $8,
           enable_system = $9,
           sound_enabled = $10,
           only_high_priority = $11,
           updated_at = NOW()
       WHERE employee_id = $1`,
      [
        user.sub,
        next.enableSales,
        next.enableInvoices,
        next.enableDelivery,
        next.enableCustomers,
        next.enableInventory,
        next.enableHr,
        next.enableFeedback,
        next.enableSystem,
        next.soundEnabled,
        next.onlyHighPriority,
      ],
    );

    return { employeeId: user.sub, ...next };
  }

  async broadcast(
    user: TokenPayload,
    dto: {
      title: string;
      message: string;
      priority?: NotificationPriority;
      category?: NotificationCategory;
      targetScope: 'all' | 'roles' | 'employees';
      roleKeys?: RoleKey[];
      employeeIds?: number[];
      actionUrl?: string;
    },
  ) {
    if (!dto.title?.trim() || !dto.message?.trim()) {
      throw new BadRequestException('العنوان ونص الإشعار مطلوبان');
    }

    const actorRes = await this.db.query<{ full_name: string }>(
      `SELECT full_name FROM employees WHERE id = $1`,
      [user.sub],
    );
    const actorName = actorRes.rows[0]?.full_name || user.username;

    let recipientIds: number[] | undefined;
    let roleKeys: RoleKey[] | undefined;

    if (dto.targetScope === 'all') {
      const allRes = await this.db.query<{ id: number }>(`SELECT id FROM employees`);
      recipientIds = allRes.rows.map((r) => r.id);
    } else if (dto.targetScope === 'roles') {
      if (!dto.roleKeys || dto.roleKeys.length === 0) {
        throw new BadRequestException('يرجى اختيار رتبة وظيفية واحدة على الأقل');
      }
      roleKeys = dto.roleKeys;
    } else if (dto.targetScope === 'employees') {
      if (!dto.employeeIds || dto.employeeIds.length === 0) {
        throw new BadRequestException('يرجى اختيار موظف واحد على الأقل');
      }
      recipientIds = dto.employeeIds;
    }

    const count = await this.dispatch({
      recipientIds,
      roleKeys,
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName,
      type: 'admin_broadcast',
      category: dto.category || 'system',
      priority: dto.priority || 'normal',
      title: dto.title.trim(),
      message: dto.message.trim(),
      actionUrl: dto.actionUrl?.trim() || null,
      entityType: 'system',
      metadata: { targetScope: dto.targetScope },
    });

    return { sentCount: count };
  }
}
