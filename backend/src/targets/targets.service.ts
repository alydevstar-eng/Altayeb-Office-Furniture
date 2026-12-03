import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface UpsertTargetDto {
  targetMonth: string; // YYYY-MM
  scopeType: 'employee' | 'showroom';
  employeeId?: number | null;
  showroomId?: number | null;
  targetAmount: number;
  commissionRate?: number;
  bonusRate?: number;
  minRatingForBonus?: number;
  notes?: string | null;
}

@Injectable()
export class TargetsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  async findByMonth(user: TokenPayload, monthParam?: string) {
    const month =
      monthParam && /^\d{4}-\d{2}$/.test(monthParam.trim())
        ? monthParam.trim()
        : new Date().toISOString().slice(0, 7);

    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';

    let myShowroomId: number | null = null;
    if (!isManager) {
      const meRes = await this.db.query<{ showroom_id: number | null }>(
        'SELECT showroom_id FROM employees WHERE id = $1',
        [user.sub],
      );
      myShowroomId = meRes.rows[0]?.showroom_id ?? null;
    }

    const res = await this.db.query<{
      id: number;
      target_month: string;
      scope_type: 'employee' | 'showroom';
      employee_id: number | null;
      employee_name: string | null;
      employee_code: string | null;
      showroom_id: number | null;
      showroom_name: string | null;
      target_amount: string;
      commission_rate: string;
      bonus_rate: string;
      min_rating_for_bonus: string;
      notes: string | null;
      achieved_sales: string;
      paid_sales: string;
      invoices_count: string;
      avg_rating: string | null;
      feedback_count: string;
    }>(
      `SELECT
         t.*,
         e.full_name AS employee_name,
         e.employee_code,
         COALESCE(sr_t.name, sr_e.name) AS showroom_name,
         CASE
           WHEN t.scope_type = 'employee' THEN COALESCE((
             SELECT SUM(GREATEST(0,
               (CASE WHEN si.currency = 'USD' THEN COALESCE(si.total_amount_egp, si.total_amount * COALESCE(si.rate_snapshot, 1)) ELSE si.total_amount END)
               - (CASE WHEN si.currency = 'USD' THEN COALESCE(si.returned_amount, 0) * COALESCE(si.rate_snapshot, 1) ELSE COALESCE(si.returned_amount, 0) END)
             ))::text
             FROM sales_invoices si
             WHERE si.employee_id = t.employee_id
               AND si.status <> 'cancelled'
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
           ELSE COALESCE((
             SELECT SUM(GREATEST(0,
               (CASE WHEN si.currency = 'USD' THEN COALESCE(si.total_amount_egp, si.total_amount * COALESCE(si.rate_snapshot, 1)) ELSE si.total_amount END)
               - (CASE WHEN si.currency = 'USD' THEN COALESCE(si.returned_amount, 0) * COALESCE(si.rate_snapshot, 1) ELSE COALESCE(si.returned_amount, 0) END)
             ))::text
             FROM sales_invoices si
             JOIN employees emp ON emp.id = si.employee_id
             WHERE emp.showroom_id = t.showroom_id
               AND si.status <> 'cancelled'
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
         END AS achieved_sales,
         CASE
           WHEN t.scope_type = 'employee' THEN COALESCE((
             SELECT SUM(CASE WHEN si.currency = 'USD' THEN si.paid_amount * COALESCE(si.rate_snapshot, 1) ELSE si.paid_amount END)::text
             FROM sales_invoices si
             WHERE si.employee_id = t.employee_id
               AND si.status <> 'cancelled'
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
           ELSE COALESCE((
             SELECT SUM(CASE WHEN si.currency = 'USD' THEN si.paid_amount * COALESCE(si.rate_snapshot, 1) ELSE si.paid_amount END)::text
             FROM sales_invoices si
             JOIN employees emp ON emp.id = si.employee_id
             WHERE emp.showroom_id = t.showroom_id
               AND si.status <> 'cancelled'
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
         END AS paid_sales,
         CASE
           WHEN t.scope_type = 'employee' THEN COALESCE((
             SELECT COUNT(*)::text
             FROM sales_invoices si
             WHERE si.employee_id = t.employee_id
               AND si.status <> 'cancelled'
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
           ELSE COALESCE((
             SELECT COUNT(*)::text
             FROM sales_invoices si
             JOIN employees emp ON emp.id = si.employee_id
             WHERE emp.showroom_id = t.showroom_id
               AND si.status <> 'cancelled'
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
         END AS invoices_count,
         CASE
           WHEN t.scope_type = 'employee' THEN (
             SELECT ROUND(AVG((cf.employee_rating + cf.product_rating + cf.delivery_rating) / 3.0), 2)::text
             FROM customer_feedbacks cf
             JOIN sales_invoices si ON si.id = cf.invoice_id
             WHERE si.employee_id = t.employee_id
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           )
           ELSE (
             SELECT ROUND(AVG((cf.employee_rating + cf.product_rating + cf.delivery_rating) / 3.0), 2)::text
             FROM customer_feedbacks cf
             JOIN sales_invoices si ON si.id = cf.invoice_id
             JOIN employees emp ON emp.id = si.employee_id
             WHERE emp.showroom_id = t.showroom_id
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           )
         END AS avg_rating,
         CASE
           WHEN t.scope_type = 'employee' THEN COALESCE((
             SELECT COUNT(*)::text
             FROM customer_feedbacks cf
             JOIN sales_invoices si ON si.id = cf.invoice_id
             WHERE si.employee_id = t.employee_id
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
           ELSE COALESCE((
             SELECT COUNT(*)::text
             FROM customer_feedbacks cf
             JOIN sales_invoices si ON si.id = cf.invoice_id
             JOIN employees emp ON emp.id = si.employee_id
             WHERE emp.showroom_id = t.showroom_id
               AND TO_CHAR(si.invoice_date, 'YYYY-MM') = t.target_month
           ), '0')
         END AS feedback_count
       FROM sales_targets t
       LEFT JOIN employees e ON e.id = t.employee_id
       LEFT JOIN showrooms sr_e ON sr_e.id = e.showroom_id
       LEFT JOIN showrooms sr_t ON sr_t.id = t.showroom_id
       WHERE t.target_month = $1
         ${
           !isManager
             ? `AND ((t.scope_type = 'employee' AND t.employee_id = $2) OR (t.scope_type = 'showroom' AND t.showroom_id = $3))`
             : ''
         }
       ORDER BY t.scope_type ASC, achieved_sales DESC`,
      !isManager ? [month, user.sub, myShowroomId] : [month],
    );

    const items = res.rows.map((r) => {
      const targetAmount = Number(r.target_amount);
      const achievedSales = Number(r.achieved_sales);
      const paidSales = Number(r.paid_sales);
      const commissionRate = Number(r.commission_rate);
      const bonusRate = Number(r.bonus_rate);
      const minRatingForBonus = Number(r.min_rating_for_bonus);
      const avgRating = r.avg_rating !== null ? Number(r.avg_rating) : null;
      const feedbackCount = Number(r.feedback_count);

      const achievementPct =
        targetAmount > 0
          ? Number(((achievedSales / targetAmount) * 100).toFixed(1))
          : 0;
      const baseCommission = Number(((achievedSales * commissionRate) / 100).toFixed(2));

      const ratingQualified =
        avgRating === null || avgRating >= minRatingForBonus;
      const bonusQualified = achievementPct >= 100 && ratingQualified;
      const bonusCommission = bonusQualified
        ? Number(((achievedSales * bonusRate) / 100).toFixed(2))
        : 0;

      // 15% quality deduction only when rated below 3.0 stars
      const ratingPenalty =
        avgRating !== null && feedbackCount > 0 && avgRating < 3.0
          ? Number((baseCommission * 0.15).toFixed(2))
          : 0;

      const totalCommission = Number(
        Math.max(0, baseCommission + bonusCommission - ratingPenalty).toFixed(2),
      );

      return {
        id: r.id,
        targetMonth: r.target_month,
        scopeType: r.scope_type,
        employeeId: r.employee_id,
        employeeName: r.employee_name,
        employeeCode: r.employee_code,
        showroomId: r.showroom_id,
        showroomName: r.showroom_name,
        targetAmount,
        commissionRate,
        bonusRate,
        minRatingForBonus,
        notes: r.notes,
        achievedSales,
        paidSales,
        invoicesCount: Number(r.invoices_count),
        avgRating,
        feedbackCount,
        achievementPct,
        baseCommission,
        bonusCommission,
        ratingPenalty,
        totalCommission,
        bonusQualified,
      };
    });

    const empItems = items.filter((i) => i.scopeType === 'employee');
    const summaryBase = empItems.length > 0 ? empItems : items;
    const totalTarget = summaryBase.reduce((s, i) => s + i.targetAmount, 0);
    const totalAchieved = summaryBase.reduce((s, i) => s + i.achievedSales, 0);
    const totalCommission = summaryBase.reduce((s, i) => s + i.totalCommission, 0);

    return {
      month,
      items,
      summary: {
        totalTarget,
        totalAchieved,
        overallPct:
          totalTarget > 0
            ? Number(((totalAchieved / totalTarget) * 100).toFixed(1))
            : 0,
        totalCommission,
      },
    };
  }

  async upsert(dto: UpsertTargetDto, actor: TokenPayload) {
    if (!dto.targetMonth || !/^\d{4}-\d{2}$/.test(dto.targetMonth.trim())) {
      throw new BadRequestException('يرجى تحديد الشهر بصيغة صحيحة (YYYY-MM)');
    }
    const targetAmount = Number(dto.targetAmount || 0);
    if (targetAmount <= 0) {
      throw new BadRequestException('قيمة التارجت يجب أن تكون أكبر من صفر');
    }

    const commissionRate = Math.max(0, Number(dto.commissionRate ?? 2.0));
    const bonusRate = Math.max(0, Number(dto.bonusRate ?? 0.5));
    const minRatingForBonus = Math.min(5, Math.max(1, Number(dto.minRatingForBonus ?? 4.0)));

    if (dto.scopeType === 'employee') {
      const employeeId = Number(dto.employeeId);
      if (!employeeId) throw new BadRequestException('يرجى اختيار الموظف');

      await this.db.query(
        `INSERT INTO sales_targets (
           target_month, scope_type, employee_id, showroom_id,
           target_amount, commission_rate, bonus_rate, min_rating_for_bonus, notes, created_by_id
         )
         VALUES ($1, 'employee', $2, NULL, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (target_month, employee_id)
         WHERE scope_type = 'employee' AND employee_id IS NOT NULL
         DO UPDATE SET
           target_amount = EXCLUDED.target_amount,
           commission_rate = EXCLUDED.commission_rate,
           bonus_rate = EXCLUDED.bonus_rate,
           min_rating_for_bonus = EXCLUDED.min_rating_for_bonus,
           notes = EXCLUDED.notes,
           updated_at = NOW()`,
        [
          dto.targetMonth.trim(),
          employeeId,
          targetAmount,
          commissionRate,
          bonusRate,
          minRatingForBonus,
          dto.notes?.trim() || null,
          actor.sub,
        ],
      );

      await this.notifications.safeDispatch({
        recipientIds: [employeeId],
        excludeActorId: actor.sub,
        actorId: actor.sub,
        actorName: actor.username,
        type: 'target_assigned',
        category: 'sales',
        priority: 'normal',
        title: `تحديد تارجت شهر ${dto.targetMonth}`,
        message: `تم تحديد تارجت المبيعات الخاص بك لشهر ${dto.targetMonth} بمبلغ ${targetAmount.toLocaleString('en-US')} ج.م (عمولة ${commissionRate}% + بونص ${bonusRate}%)`,
        actionUrl: '/crm/targets',
        entityType: 'target',
        entityId: employeeId,
      });
    } else {
      const showroomId = Number(dto.showroomId);
      if (!showroomId) throw new BadRequestException('يرجى اختيار المعرض');

      await this.db.query(
        `INSERT INTO sales_targets (
           target_month, scope_type, employee_id, showroom_id,
           target_amount, commission_rate, bonus_rate, min_rating_for_bonus, notes, created_by_id
         )
         VALUES ($1, 'showroom', NULL, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (target_month, showroom_id)
         WHERE scope_type = 'showroom' AND showroom_id IS NOT NULL
         DO UPDATE SET
           target_amount = EXCLUDED.target_amount,
           commission_rate = EXCLUDED.commission_rate,
           bonus_rate = EXCLUDED.bonus_rate,
           min_rating_for_bonus = EXCLUDED.min_rating_for_bonus,
           notes = EXCLUDED.notes,
           updated_at = NOW()`,
        [
          dto.targetMonth.trim(),
          showroomId,
          targetAmount,
          commissionRate,
          bonusRate,
          minRatingForBonus,
          dto.notes?.trim() || null,
          actor.sub,
        ],
      );
    }

    return this.findByMonth(actor, dto.targetMonth);
  }

  async delete(id: number) {
    const res = await this.db.query('DELETE FROM sales_targets WHERE id = $1', [id]);
    if ((res.rowCount || 0) === 0) {
      throw new NotFoundException('التارجت غير موجود');
    }
    return { deleted: true, id };
  }
}
