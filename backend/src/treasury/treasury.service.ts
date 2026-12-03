import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class TreasuryService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async listAccounts() {
    const res = await this.db.query<{
      id: number;
      name: string;
      account_type: string;
      currency: string;
      balance: string;
      notes: string | null;
      is_active: boolean;
      created_at: Date;
    }>(
      `SELECT id, name, account_type, currency, balance::text, notes, is_active, created_at
       FROM treasury_accounts
       ORDER BY id ASC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      accountType: r.account_type,
      currency: r.currency as 'EGP' | 'USD',
      balance: Number(r.balance || 0),
      notes: r.notes,
      isActive: r.is_active,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async createAccount(
    dto: {
      name: string;
      accountType?: string;
      currency?: 'EGP' | 'USD';
      initialBalance?: number;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException('اسم الخزنة / الحساب مطلوب');
    const currency = dto.currency === 'USD' ? 'USD' : 'EGP';
    const initial = Math.max(0, Number(dto.initialBalance || 0));

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO treasury_accounts (name, account_type, currency, balance, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [name, dto.accountType || 'cashbox', currency, initial, dto.notes?.trim() || null],
    );
    const id = ins.rows[0].id;
    if (initial > 0) {
      await this.db.query(
        `INSERT INTO treasury_transactions
         (account_id, tx_type, category, amount, balance_after, description, created_by_id, created_by_name)
         VALUES ($1, 'in', 'deposit', $2, $2, 'رصيد افتتاحي للخزنة', $3, $4)`,
        [id, initial, user.sub, user.username],
      );
    }
    return { id, name, currency, balance: initial };
  }

  async getAccount(id: number) {
    const res = await this.db.query<{
      id: number;
      name: string;
      account_type: string;
      currency: string;
      balance: string;
      notes: string | null;
      is_active: boolean;
      created_at: Date;
    }>(
      `SELECT id, name, account_type, currency, balance::text, notes, is_active, created_at
       FROM treasury_accounts WHERE id = $1`,
      [id],
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundException('الخزنة غير موجودة');
    return {
      id: r.id,
      name: r.name,
      accountType: r.account_type,
      currency: r.currency as 'EGP' | 'USD',
      balance: Number(r.balance || 0),
      notes: r.notes,
      isActive: r.is_active,
      createdAt: r.created_at.toISOString(),
    };
  }

  async updateAccount(
    id: number,
    dto: { name?: string; accountType?: string; notes?: string; isActive?: boolean },
    user: TokenPayload,
  ) {
    const cur = await this.getAccount(id);
    const nextName = dto.name?.trim() || cur.name;
    await this.db.query(
      `UPDATE treasury_accounts
       SET name = $1, account_type = $2, notes = $3, is_active = $4, updated_at = NOW()
       WHERE id = $5`,
      [
        nextName,
        dto.accountType || cur.accountType,
        dto.notes !== undefined ? dto.notes.trim() || null : cur.notes,
        dto.isActive !== undefined ? dto.isActive : cur.isActive,
        id,
      ],
    );
    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'account_update',
      entityType: 'treasury_account',
      entityId: id,
      entityLabel: nextName,
      summary: `تعديل بيانات الخزنة "${nextName}"`,
    });
    return this.getAccount(id);
  }

  async deleteAccount(id: number, user: TokenPayload) {
    const cur = await this.getAccount(id);
    const txRes = await this.db.query<{ c: string }>(
      'SELECT COUNT(*)::text AS c FROM treasury_transactions WHERE account_id = $1',
      [id],
    );
    if (Number(txRes.rows[0]?.c || 0) > 0) {
      throw new BadRequestException(
        'لا يمكن حذف خزنة تحتوي على حركات مالية مسجلة؛ احذف الحركات أولاً أو قم بتعطيلها',
      );
    }
    await this.db.query('DELETE FROM treasury_accounts WHERE id = $1', [id]);
    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'account_delete',
      entityType: 'treasury_account',
      entityId: id,
      entityLabel: cur.name,
      summary: `حذف الخزنة "${cur.name}"`,
    });
    return { deleted: true, id };
  }

  async getTransaction(id: number) {
    const res = await this.db.query<{
      id: number;
      account_id: number;
      account_name: string;
      currency: string;
      tx_type: string;
      category: string;
      amount: string;
      balance_after: string;
      tx_date: string;
      employee_id: number | null;
      description: string | null;
    }>(
      `SELECT t.id, t.account_id, a.name AS account_name, a.currency,
              t.tx_type, t.category, t.amount::text, t.balance_after::text,
              TO_CHAR(t.tx_date, 'YYYY-MM-DD') AS tx_date,
              t.employee_id, t.description
       FROM treasury_transactions t
       JOIN treasury_accounts a ON a.id = t.account_id
       WHERE t.id = $1`,
      [id],
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundException('الحركة غير موجودة');
    return {
      id: r.id,
      accountId: r.account_id,
      accountName: r.account_name,
      currency: r.currency as 'EGP' | 'USD',
      txType: r.tx_type as 'in' | 'out',
      category: r.category,
      amount: Number(r.amount || 0),
      balanceAfter: Number(r.balance_after || 0),
      txDate: r.tx_date,
      employeeId: r.employee_id,
      description: r.description,
    };
  }

  async updateTransaction(
    id: number,
    dto: { category?: string; amount?: number; txDate?: string; description?: string },
    user: TokenPayload,
  ) {
    const cur = await this.getTransaction(id);
    const nextAmount =
      dto.amount !== undefined ? Number(dto.amount) : cur.amount;
    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      throw new BadRequestException('المبلغ يجب أن يكون أكبر من صفر');
    }
    const diff = nextAmount - cur.amount;
    const balanceDelta = cur.txType === 'in' ? diff : -diff;

    if (balanceDelta !== 0) {
      await this.db.query(
        'UPDATE treasury_accounts SET balance = balance + $1, updated_at = NOW() WHERE id = $2',
        [balanceDelta, cur.accountId],
      );
    }

    await this.db.query(
      `UPDATE treasury_transactions
       SET category = $1,
           amount = $2,
           balance_after = balance_after + $3,
           tx_date = COALESCE($4::date, tx_date),
           description = $5
       WHERE id = $6`,
      [
        dto.category || cur.category,
        nextAmount,
        balanceDelta,
        dto.txDate?.trim() || null,
        dto.description !== undefined ? dto.description.trim() || null : cur.description,
        id,
      ],
    );

    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'transaction_update',
      entityType: 'treasury_transaction',
      entityId: id,
      entityLabel: cur.accountName,
      summary: `تعديل حركة خزنة #${id} (${cur.amount} ← ${nextAmount})`,
    });
    return this.getTransaction(id);
  }

  async deleteTransaction(id: number, user: TokenPayload) {
    const cur = await this.getTransaction(id);
    const reverseDelta = cur.txType === 'in' ? -cur.amount : cur.amount;
    await this.db.query(
      'UPDATE treasury_accounts SET balance = balance + $1, updated_at = NOW() WHERE id = $2',
      [reverseDelta, cur.accountId],
    );
    await this.db.query('DELETE FROM treasury_transactions WHERE id = $1', [id]);
    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'transaction_delete',
      entityType: 'treasury_transaction',
      entityId: id,
      entityLabel: cur.accountName,
      summary: `حذف حركة خزنة #${id} بقيمة ${cur.amount} ${cur.currency}`,
    });
    return { deleted: true, id };
  }

  async listTransactions(filters?: {
    accountId?: number;
    txType?: string;
    category?: string;
    q?: string;
  }) {
    const accountId = filters?.accountId || null;
    const txType = filters?.txType?.trim() || null;
    const category = filters?.category?.trim() || null;
    const q = filters?.q?.trim() || null;

    const res = await this.db.query<{
      id: number;
      account_id: number;
      account_name: string;
      currency: string;
      tx_type: string;
      category: string;
      amount: string;
      balance_after: string;
      tx_date: string;
      reference_type: string | null;
      reference_id: number | null;
      employee_id: number | null;
      employee_name: string | null;
      invoice_id: number | null;
      invoice_number: string | null;
      description: string | null;
      created_by_name: string | null;
      created_at: Date;
    }>(
      `SELECT t.id, t.account_id, a.name AS account_name, a.currency,
              t.tx_type, t.category, t.amount::text, t.balance_after::text,
              TO_CHAR(t.tx_date, 'YYYY-MM-DD') AS tx_date,
              t.reference_type, t.reference_id,
              t.employee_id, e.full_name AS employee_name,
              t.invoice_id, si.invoice_number,
              t.description, t.created_by_name, t.created_at
       FROM treasury_transactions t
       JOIN treasury_accounts a ON a.id = t.account_id
       LEFT JOIN employees e ON e.id = t.employee_id
       LEFT JOIN sales_invoices si ON si.id = t.invoice_id
       WHERE ($1::int IS NULL OR t.account_id = $1)
         AND ($2::text IS NULL OR t.tx_type = $2)
         AND ($3::text IS NULL OR t.category = $3)
         AND ($4::text IS NULL OR COALESCE(t.description, '') ILIKE '%' || $4 || '%' OR COALESCE(e.full_name, '') ILIKE '%' || $4 || '%')
       ORDER BY t.tx_date DESC, t.id DESC
       LIMIT 300`,
      [accountId, txType, category, q],
    );

    return res.rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      accountName: r.account_name,
      currency: r.currency as 'EGP' | 'USD',
      txType: r.tx_type as 'in' | 'out',
      category: r.category,
      amount: Number(r.amount || 0),
      balanceAfter: Number(r.balance_after || 0),
      txDate: r.tx_date,
      referenceType: r.reference_type,
      referenceId: r.reference_id,
      employeeId: r.employee_id,
      employeeName: r.employee_name,
      invoiceId: r.invoice_id,
      invoiceNumber: r.invoice_number,
      description: r.description,
      createdByName: r.created_by_name,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async recordTransaction(
    dto: {
      accountId: number;
      txType: 'in' | 'out' | 'transfer';
      targetAccountId?: number | null;
      category?: string;
      amount: number;
      txDate?: string;
      description?: string;
      employeeId?: number | null;
      invoiceId?: number | null;
      referenceType?: string | null;
      referenceId?: number | null;
    },
    user: TokenPayload,
  ) {
    const amount = Number(dto.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('المبلغ يجب أن يكون أكبر من صفر');
    }

    const accRes = await this.db.query<{
      id: number;
      name: string;
      balance: string;
      currency: string;
    }>('SELECT id, name, balance::text, currency FROM treasury_accounts WHERE id = $1', [
      dto.accountId,
    ]);
    const acc = accRes.rows[0];
    if (!acc) throw new NotFoundException('الخزنة غير موجودة');

    const currentBal = Number(acc.balance || 0);
    const txDate = dto.txDate?.trim() || new Date().toISOString().slice(0, 10);

    if (dto.txType === 'transfer') {
      if (!dto.targetAccountId || dto.targetAccountId === dto.accountId) {
        throw new BadRequestException('اختر خزنة مستلمة مختلفة للتحويل');
      }
      const targetRes = await this.db.query<{ id: number; name: string; balance: string }>(
        'SELECT id, name, balance::text FROM treasury_accounts WHERE id = $1',
        [dto.targetAccountId],
      );
      const target = targetRes.rows[0];
      if (!target) throw new NotFoundException('الخزنة المستلمة غير موجودة');

      const nextSourceBal = Number((currentBal - amount).toFixed(2));
      const nextTargetBal = Number((Number(target.balance || 0) + amount).toFixed(2));

      await this.db.query(
        'UPDATE treasury_accounts SET balance = $1, updated_at = NOW() WHERE id = $2',
        [nextSourceBal, acc.id],
      );
      await this.db.query(
        'UPDATE treasury_accounts SET balance = $1, updated_at = NOW() WHERE id = $2',
        [nextTargetBal, target.id],
      );

      await this.db.query(
        `INSERT INTO treasury_transactions
         (account_id, tx_type, category, amount, balance_after, tx_date, description, created_by_id, created_by_name)
         VALUES ($1, 'out', 'transfer', $2, $3, $4::date, $5, $6, $7)`,
        [
          acc.id,
          amount,
          nextSourceBal,
          txDate,
          dto.description?.trim() || `تحويل إلى ${target.name}`,
          user.sub,
          user.username,
        ],
      );
      await this.db.query(
        `INSERT INTO treasury_transactions
         (account_id, tx_type, category, amount, balance_after, tx_date, description, created_by_id, created_by_name)
         VALUES ($1, 'in', 'transfer', $2, $3, $4::date, $5, $6, $7)`,
        [
          target.id,
          amount,
          nextTargetBal,
          txDate,
          dto.description?.trim() || `تحويل وارد من ${acc.name}`,
          user.sub,
          user.username,
        ],
      );
      return { ok: true, balanceAfter: nextSourceBal };
    }

    const delta = dto.txType === 'in' ? amount : -amount;
    const nextBalance = Number((currentBal + delta).toFixed(2));

    await this.db.query(
      'UPDATE treasury_accounts SET balance = $1, updated_at = NOW() WHERE id = $2',
      [nextBalance, acc.id],
    );

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO treasury_transactions
       (account_id, tx_type, category, amount, balance_after, tx_date, reference_type, reference_id, employee_id, invoice_id, description, created_by_id, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        acc.id,
        dto.txType,
        dto.category || (dto.txType === 'in' ? 'deposit' : 'expense'),
        amount,
        nextBalance,
        txDate,
        dto.referenceType || null,
        dto.referenceId || null,
        dto.employeeId || null,
        dto.invoiceId || null,
        dto.description?.trim() || null,
        user.sub,
        user.username,
      ],
    );

    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: dto.txType === 'in' ? 'deposit' : 'withdrawal',
      entityType: 'treasury_account',
      entityId: acc.id,
      entityLabel: acc.name,
      summary: `${dto.txType === 'in' ? 'إيداع' : 'صرف'} ${amount} ${acc.currency} — ${dto.description || acc.name}`,
      afterData: { balanceAfter: nextBalance, amount },
    });

    return { ok: true, id: ins.rows[0].id, balanceAfter: nextBalance };
  }

  async listAdvances(
    user: TokenPayload,
    filters?: { employeeId?: number; status?: string; q?: string },
  ) {
    const canViewAll = ['gm', 'hr', 'sales_manager'].includes(user.roleKey);
    const targetEmpId = canViewAll ? (filters?.employeeId || null) : user.sub;
    const status = filters?.status?.trim() || null;
    const q = filters?.q?.trim() || null;

    const [advRes, repRes] = await Promise.all([
      this.db.query<{
        id: number;
        advance_number: string;
        employee_id: number;
        employee_name: string;
        employee_code: string | null;
        department: string | null;
        treasury_account_id: number | null;
        treasury_name: string | null;
        currency: string | null;
        amount: string;
        paid_amount: string;
        remaining_amount: string;
        status: string;
        advance_date: string;
        due_date: string | null;
        reason: string | null;
        notes: string | null;
        created_at: Date;
      }>(
        `SELECT a.id, a.advance_number, a.employee_id, e.full_name AS employee_name,
                e.employee_code, e.department,
                a.treasury_account_id, ta.name AS treasury_name, ta.currency,
                a.amount::text, a.paid_amount::text, a.remaining_amount::text,
                a.status, TO_CHAR(a.advance_date, 'YYYY-MM-DD') AS advance_date,
                TO_CHAR(a.due_date, 'YYYY-MM-DD') AS due_date,
                a.reason, a.notes, a.created_at
         FROM employee_advances a
         JOIN employees e ON e.id = a.employee_id
         LEFT JOIN treasury_accounts ta ON ta.id = a.treasury_account_id
         WHERE ($1::int IS NULL OR a.employee_id = $1)
           AND ($2::text IS NULL OR a.status = $2)
           AND ($3::text IS NULL OR a.advance_number ILIKE '%' || $3 || '%' OR e.full_name ILIKE '%' || $3 || '%' OR COALESCE(a.reason, '') ILIKE '%' || $3 || '%')
         ORDER BY a.id DESC`,
        [targetEmpId, status, q],
      ),
      this.db.query<{
        id: number;
        advance_id: number;
        treasury_account_id: number | null;
        treasury_name: string | null;
        amount: string;
        repayment_date: string;
        method: string;
        notes: string | null;
      }>(
        `SELECT r.id, r.advance_id, r.treasury_account_id, ta.name AS treasury_name,
                r.amount::text, TO_CHAR(r.repayment_date, 'YYYY-MM-DD') AS repayment_date,
                r.method, r.notes
         FROM employee_advance_repayments r
         LEFT JOIN treasury_accounts ta ON ta.id = r.treasury_account_id
         ORDER BY r.id DESC`,
      ),
    ]);

    const repMap = new Map<number, typeof repRes.rows>();
    for (const r of repRes.rows) {
      const list = repMap.get(r.advance_id) || [];
      list.push(r);
      repMap.set(r.advance_id, list);
    }

    const items = advRes.rows.map((r) => ({
      id: r.id,
      advanceNumber: r.advance_number,
      employeeId: r.employee_id,
      employeeName: r.employee_name,
      employeeCode: r.employee_code,
      department: r.department,
      treasuryAccountId: r.treasury_account_id,
      treasuryName: r.treasury_name,
      currency: (r.currency || 'EGP') as 'EGP' | 'USD',
      amount: Number(r.amount || 0),
      paidAmount: Number(r.paid_amount || 0),
      remainingAmount: Number(r.remaining_amount || 0),
      status: r.status,
      advanceDate: r.advance_date,
      dueDate: r.due_date,
      reason: r.reason,
      notes: r.notes,
      createdAt: r.created_at.toISOString(),
      repayments: (repMap.get(r.id) || []).map((rp) => ({
        id: rp.id,
        treasuryAccountId: rp.treasury_account_id,
        treasuryName: rp.treasury_name,
        amount: Number(rp.amount || 0),
        repaymentDate: rp.repayment_date,
        method: rp.method,
        notes: rp.notes,
      })),
    }));

    const summary = {
      count: items.length,
      totalDisbursed: Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2)),
      totalPaid: Number(items.reduce((s, i) => s + i.paidAmount, 0).toFixed(2)),
      totalRemaining: Number(items.reduce((s, i) => s + i.remainingAmount, 0).toFixed(2)),
    };

    return { summary, items };
  }

  async createAdvance(
    dto: {
      employeeId: number;
      treasuryAccountId: number;
      amount: number;
      advanceDate?: string;
      dueDate?: string | null;
      reason?: string;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const amount = Number(dto.amount || 0);
    if (!dto.employeeId || amount <= 0) {
      throw new BadRequestException('اختر الموظف وأدخل مبلغ السلفة بشكل صحيح');
    }
    if (!dto.treasuryAccountId) {
      throw new BadRequestException('اختر الخزنة التي سيتم الصرف منها');
    }

    const empRes = await this.db.query<{ id: number; full_name: string }>(
      'SELECT id, full_name FROM employees WHERE id = $1',
      [dto.employeeId],
    );
    const emp = empRes.rows[0];
    if (!emp) throw new NotFoundException('الموظف غير موجود');

    const dateStr = (dto.advanceDate?.trim() || new Date().toISOString().slice(0, 10)).replace(
      /-/g,
      '',
    );
    const seqRes = await this.db.query<{ c: string }>(
      'SELECT COUNT(*)::text AS c FROM employee_advances',
    );
    const advNumber = `ADV-${dateStr}-${String(Number(seqRes.rows[0]?.c || 0) + 1).padStart(3, '0')}`;

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO employee_advances
       (advance_number, employee_id, treasury_account_id, amount, paid_amount, remaining_amount, status, advance_date, due_date, reason, notes, approved_by_id, created_by_id)
       VALUES ($1, $2, $3, $4, 0, $4, 'approved', $5::date, $6::date, $7, $8, $9, $9)
       RETURNING id`,
      [
        advNumber,
        dto.employeeId,
        dto.treasuryAccountId,
        amount,
        dto.advanceDate?.trim() || new Date().toISOString().slice(0, 10),
        dto.dueDate?.trim() || null,
        dto.reason?.trim() || null,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );
    const advId = ins.rows[0].id;

    // Deduct from treasury automatically
    await this.recordTransaction(
      {
        accountId: dto.treasuryAccountId,
        txType: 'out',
        category: 'employee_advance',
        amount,
        txDate: dto.advanceDate,
        employeeId: dto.employeeId,
        referenceType: 'employee_advance',
        referenceId: advId,
        description: `صرف سلفة (${advNumber}) للموظف: ${emp.full_name}${dto.reason ? ` — ${dto.reason}` : ''}`,
      },
      user,
    );

    return { id: advId, advanceNumber: advNumber };
  }

  async repayAdvance(
    advanceId: number,
    dto: {
      treasuryAccountId: number;
      amount: number;
      repaymentDate?: string;
      method?: string;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const amount = Number(dto.amount || 0);
    if (amount <= 0) throw new BadRequestException('مبلغ السداد يجب أن يكون أكبر من صفر');

    const advRes = await this.db.query<{
      id: number;
      advance_number: string;
      employee_id: number;
      employee_name: string;
      amount: string;
      paid_amount: string;
      remaining_amount: string;
      treasury_account_id: number | null;
    }>(
      `SELECT a.id, a.advance_number, a.employee_id, e.full_name AS employee_name,
              a.amount::text, a.paid_amount::text, a.remaining_amount::text, a.treasury_account_id
       FROM employee_advances a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.id = $1`,
      [advanceId],
    );
    const adv = advRes.rows[0];
    if (!adv) throw new NotFoundException('السلفة غير موجودة');

    const remaining = Number(adv.remaining_amount || 0);
    if (amount > remaining) {
      throw new BadRequestException(`المبلغ المدخل أكبر من المتبقي (${remaining})`);
    }

    const accountId = dto.treasuryAccountId || adv.treasury_account_id;
    if (!accountId) throw new BadRequestException('اختر الخزنة المستلمة للسداد');

    const nextPaid = Number((Number(adv.paid_amount || 0) + amount).toFixed(2));
    const nextRemaining = Number((remaining - amount).toFixed(2));
    const nextStatus = nextRemaining <= 0 ? 'paid' : 'partially_paid';

    await this.db.query(
      `INSERT INTO employee_advance_repayments
       (advance_id, treasury_account_id, amount, repayment_date, method, notes, created_by_id)
       VALUES ($1, $2, $3, $4::date, $5, $6, $7)`,
      [
        advanceId,
        accountId,
        amount,
        dto.repaymentDate?.trim() || new Date().toISOString().slice(0, 10),
        dto.method || 'cash',
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    await this.db.query(
      `UPDATE employee_advances
       SET paid_amount = $1, remaining_amount = $2, status = $3, updated_at = NOW()
       WHERE id = $4`,
      [nextPaid, nextRemaining, nextStatus, advanceId],
    );

    // Deposit back into treasury automatically
    await this.recordTransaction(
      {
        accountId,
        txType: 'in',
        category: 'advance_repayment',
        amount,
        txDate: dto.repaymentDate,
        employeeId: adv.employee_id,
        referenceType: 'employee_advance',
        referenceId: advanceId,
        description: `سداد سلفة (${adv.advance_number}) من الموظف: ${adv.employee_name}`,
      },
      user,
    );

    return { ok: true, paidAmount: nextPaid, remainingAmount: nextRemaining, status: nextStatus };
  }

  async bulkRepayAdvances(
    dto: {
      scope: 'employee' | 'all';
      employeeId?: number;
      treasuryAccountId: number;
      repaymentDate?: string;
      method?: string;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    if (!dto.treasuryAccountId) {
      throw new BadRequestException('اختر الخزنة المستلمة للتحصيل');
    }
    if (dto.scope === 'employee' && !dto.employeeId) {
      throw new BadRequestException('اختر الموظف المطلوب تسديد سلفياته');
    }

    const params: unknown[] = [];
    let where = 'remaining_amount > 0';
    if (dto.scope === 'employee' && dto.employeeId) {
      params.push(Number(dto.employeeId));
      where += ` AND employee_id = $${params.length}`;
    }

    const activeRes = await this.db.query<{ id: number; remaining_amount: string }>(
      `SELECT id, remaining_amount::text FROM employee_advances WHERE ${where} ORDER BY id ASC`,
      params,
    );
    if (activeRes.rows.length === 0) {
      throw new BadRequestException('لا توجد سلفيات متبقية للتحصيل');
    }

    let totalCollected = 0;
    const defaultNote =
      dto.scope === 'all'
        ? 'تحصيل جماعي للسلفيات دفعة واحدة'
        : 'تسديد جميع سلفيات الموظف دفعة واحدة';

    for (const row of activeRes.rows) {
      const rem = Number(row.remaining_amount || 0);
      if (rem <= 0) continue;
      await this.repayAdvance(
        row.id,
        {
          treasuryAccountId: dto.treasuryAccountId,
          amount: rem,
          repaymentDate: dto.repaymentDate,
          method: dto.method || 'cash',
          notes: dto.notes?.trim() || defaultNote,
        },
        user,
      );
      totalCollected += rem;
    }

    return {
      ok: true,
      count: activeRes.rows.length,
      totalCollected: Number(totalCollected.toFixed(2)),
    };
  }
}
