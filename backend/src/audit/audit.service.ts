import { Injectable } from '@nestjs/common';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

export type AuditCategory = 'invoices' | 'prices' | 'inventory' | 'permissions' | 'treasury';

export interface AuditLogInput {
  actor?: TokenPayload | null;
  actorId?: number | null;
  actorName?: string | null;
  actorUsername?: string | null;
  actorRole?: string | null;
  category: AuditCategory;
  action: string;
  entityType: string;
  entityId?: number | null;
  entityLabel?: string | null;
  summary: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
}

interface AuditLogRow {
  id: number;
  actor_id: number | null;
  actor_name: string | null;
  actor_username: string | null;
  actor_role: string | null;
  category: AuditCategory;
  action: string;
  entity_type: string;
  entity_id: number | null;
  entity_label: string | null;
  summary: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  created_at: Date;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  async log(input: AuditLogInput): Promise<void> {
    try {
      const actorId = input.actor?.sub ?? input.actorId ?? null;
      let actorName = input.actorName ?? null;
      let actorUsername = input.actor?.username ?? input.actorUsername ?? null;
      let actorRole = input.actor?.roleKey ?? input.actorRole ?? null;

      if (actorId && (!actorName || !actorRole)) {
        const empRes = await this.db.query<{
          full_name: string;
          username: string;
          role: string;
        }>('SELECT full_name, username, role FROM employees WHERE id = $1', [actorId]);
        if (empRes.rows[0]) {
          actorName = actorName || empRes.rows[0].full_name;
          actorUsername = actorUsername || empRes.rows[0].username;
          actorRole = actorRole || empRes.rows[0].role;
        }
      }

      await this.db.query(
        `INSERT INTO audit_logs (
           actor_id, actor_name, actor_username, actor_role,
           category, action, entity_type, entity_id, entity_label,
           summary, before_data, after_data
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb)`,
        [
          actorId,
          actorName,
          actorUsername,
          actorRole,
          input.category,
          input.action,
          input.entityType,
          input.entityId ?? null,
          input.entityLabel ?? null,
          input.summary,
          input.beforeData ? JSON.stringify(input.beforeData) : null,
          input.afterData ? JSON.stringify(input.afterData) : null,
        ],
      );
    } catch (err) {
      console.error('[AuditService] failed to write audit log:', err);
    }
  }

  async findAll(filters: {
    category?: string;
    action?: string;
    actorId?: number;
    from?: string;
    to?: string;
    q?: string;
    limit?: number;
    offset?: number;
  }) {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.category && filters.category !== 'all') {
      params.push(filters.category);
      conditions.push(`category = $${params.length}`);
    }

    if (filters.action && filters.action !== 'all') {
      params.push(filters.action);
      conditions.push(`action = $${params.length}`);
    }

    if (filters.actorId) {
      params.push(Number(filters.actorId));
      conditions.push(`actor_id = $${params.length}`);
    }

    if (filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from)) {
      params.push(filters.from);
      conditions.push(`created_at >= $${params.length}::date`);
    }

    if (filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to)) {
      params.push(filters.to);
      conditions.push(`created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    if (filters.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(summary ILIKE $${params.length} OR COALESCE(entity_label, '') ILIKE $${params.length} OR COALESCE(actor_name, '') ILIKE $${params.length} OR COALESCE(actor_username, '') ILIKE $${params.length})`,
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number(filters.limit || 60), 1), 200);
    const offset = Math.max(Number(filters.offset || 0), 0);

    const [itemsRes, totalRes, statsRes, actorsRes] = await Promise.all([
      this.db.query<AuditLogRow>(
        `SELECT *
         FROM audit_logs
         ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      this.db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM audit_logs ${whereClause}`,
        params,
      ),
      this.db.query<{
        total: string;
        invoices: string;
        prices: string;
        inventory: string;
        permissions: string;
        today_count: string;
      }>(
        `SELECT
           COUNT(*)::text AS total,
           COUNT(*) FILTER (WHERE category = 'invoices')::text AS invoices,
           COUNT(*) FILTER (WHERE category = 'prices')::text AS prices,
           COUNT(*) FILTER (WHERE category = 'inventory')::text AS inventory,
           COUNT(*) FILTER (WHERE category = 'permissions')::text AS permissions,
           COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::text AS today_count
         FROM audit_logs`,
      ),
      this.db.query<{
        actor_id: number;
        actor_name: string | null;
        actor_username: string | null;
        count: string;
      }>(
        `SELECT actor_id, MAX(actor_name) AS actor_name, MAX(actor_username) AS actor_username,
                COUNT(*)::text AS count
         FROM audit_logs
         WHERE actor_id IS NOT NULL
         GROUP BY actor_id
         ORDER BY COUNT(*) DESC
         LIMIT 25`,
      ),
    ]);

    const s = statsRes.rows[0];
    return {
      items: itemsRes.rows.map((r) => ({
        id: r.id,
        actorId: r.actor_id,
        actorName: r.actor_name,
        actorUsername: r.actor_username,
        actorRole: r.actor_role,
        category: r.category,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        entityLabel: r.entity_label,
        summary: r.summary,
        beforeData: r.before_data,
        afterData: r.after_data,
        createdAt: r.created_at.toISOString(),
      })),
      total: Number(totalRes.rows[0]?.count || 0),
      actors: actorsRes.rows.map((a) => ({
        id: a.actor_id,
        name: a.actor_name || a.actor_username || `#${a.actor_id}`,
        count: Number(a.count || 0),
      })),
      stats: {
        total: Number(s?.total || 0),
        invoices: Number(s?.invoices || 0),
        prices: Number(s?.prices || 0),
        inventory: Number(s?.inventory || 0),
        permissions: Number(s?.permissions || 0),
        todayCount: Number(s?.today_count || 0),
      },
    };
  }
}
