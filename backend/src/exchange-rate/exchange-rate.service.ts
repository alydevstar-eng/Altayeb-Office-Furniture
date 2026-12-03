import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface ExchangeRateRecord {
  id: number;
  asset: string;
  rate: number;          // benchmark.sell من Daleelak (EGP per 1 USD)
  adjustedRate: number;  // rate × (1 + marginPct/100) — المستخدم في التحويل
  marginPct: number;
  source: string;
  asOfDate: string;
  fetchedAt: string;
}

export interface CurrentRateResponse {
  record: ExchangeRateRecord;
  formula: string;
  example: { egp: number; usd: number };
  freshness: 'fresh' | 'stale' | 'fallback';
  staleHours?: number;
}

export interface ExchangeRateSettings {
  marginPct: number;
  manualRate: number | null;
  updatedAt: string;
}

const DALEELAK_URL =
  'https://getdaleelak.com/api/v1/feed.json?asset=us-dollar';
const DEFAULT_MARGIN_PCT = 10; // هامش الأمان الافتراضي 10%
const CACHE_HOURS = 6;         // تجديد السعر كل 6 ساعات
const FETCH_TIMEOUT_MS = 7000; // 7 ثواني max للجلب

@Injectable()
export class ExchangeRateService {
  private readonly logger = new Logger(ExchangeRateService.name);

  constructor(private readonly db: DatabaseService) {}

  async getSettings(): Promise<ExchangeRateSettings> {
    await this.db.query(
      `INSERT INTO exchange_rate_settings (id, margin_pct, manual_rate)
       VALUES (1, $1, NULL)
       ON CONFLICT (id) DO NOTHING`,
      [DEFAULT_MARGIN_PCT],
    );
    const res = await this.db.query<{
      margin_pct: string;
      manual_rate: string | null;
      updated_at: string;
    }>(
      `SELECT margin_pct::text, manual_rate::text, updated_at
       FROM exchange_rate_settings WHERE id = 1`,
    );
    const row = res.rows[0];
    return {
      marginPct: Number(row?.margin_pct ?? DEFAULT_MARGIN_PCT),
      manualRate: row?.manual_rate !== null && row?.manual_rate !== undefined ? Number(row.manual_rate) : null,
      updatedAt: String(row?.updated_at || new Date().toISOString()),
    };
  }

  async updateSettings(dto: {
    marginPct?: number;
    manualRate?: number | null;
  }): Promise<{ settings: ExchangeRateSettings; currentRate: CurrentRateResponse }> {
    const current = await this.getSettings();
    const nextMargin =
      dto.marginPct !== undefined && !isNaN(Number(dto.marginPct))
        ? Math.max(0, Math.min(100, Number(dto.marginPct)))
        : current.marginPct;

    let nextManual: number | null = current.manualRate;
    if (dto.manualRate !== undefined) {
      if (dto.manualRate === null || Number(dto.manualRate) <= 0) {
        nextManual = null;
      } else {
        nextManual = Number(Number(dto.manualRate).toFixed(4));
      }
    }

    await this.db.query(
      `UPDATE exchange_rate_settings
       SET margin_pct = $1, manual_rate = $2, updated_at = NOW()
       WHERE id = 1`,
      [nextMargin, nextManual],
    );

    if (nextManual !== null && nextManual > 0) {
      await this.db.query(
        `INSERT INTO exchange_rates (asset, rate, adjusted_rate, margin_pct, source, as_of_date)
         VALUES ('USD-EGP', $1, $1, 0, 'manual', CURRENT_DATE)`,
        [nextManual],
      );
    } else {
      try {
        await this.fetchAndStore(nextMargin);
      } catch (err) {
        this.logger.warn('Failed to refresh Daleelak rate after settings update', err);
      }
    }

    const [settings, currentRate] = await Promise.all([
      this.getSettings(),
      this.getCurrentRate(),
    ]);
    return { settings, currentRate };
  }

  /* ─────────────────────────────────────────────────────────────
     الدالة الرئيسية — تُرجع السعر الحالي مع cache ذكي أو السعر اليدوي
  ───────────────────────────────────────────────────────────── */
  async getCurrentRate(): Promise<CurrentRateResponse> {
    const settings = await this.getSettings();

    // 0. لو المدير العام مثبت سعر يدوي، استخدمه مباشرة
    if (settings.manualRate !== null && settings.manualRate > 0) {
      const latestManual = await this.db.query<{
        id: number;
        asset: string;
        rate: string;
        adjusted_rate: string;
        margin_pct: string;
        source: string;
        as_of_date: string;
        fetched_at: string;
      }>(
        `SELECT id, asset, rate::text, adjusted_rate::text, margin_pct::text, source, as_of_date::text, fetched_at
         FROM exchange_rates
         WHERE asset = 'USD-EGP' AND source = 'manual' AND adjusted_rate = $1
         ORDER BY fetched_at DESC
         LIMIT 1`,
        [settings.manualRate],
      );

      if (latestManual.rows[0]) {
        return this.buildResponse(latestManual.rows[0], 'fresh');
      }

      const ins = await this.db.query<{
        id: number;
        asset: string;
        rate: string;
        adjusted_rate: string;
        margin_pct: string;
        source: string;
        as_of_date: string;
        fetched_at: string;
      }>(
        `INSERT INTO exchange_rates (asset, rate, adjusted_rate, margin_pct, source, as_of_date)
         VALUES ('USD-EGP', $1, $1, 0, 'manual', CURRENT_DATE)
         RETURNING id, asset, rate::text, adjusted_rate::text, margin_pct::text,
                   source, as_of_date::text, fetched_at`,
        [settings.manualRate],
      );
      return this.buildResponse(ins.rows[0], 'fresh');
    }

    // 1. ابحث في DB عن سعر حديث من Daleelak بنفس نسبة الهامش الحالية
    const cached = await this.db.query<{
      id: number;
      asset: string;
      rate: string;
      adjusted_rate: string;
      margin_pct: string;
      source: string;
      as_of_date: string;
      fetched_at: string;
    }>(
      `SELECT id, asset, rate::text, adjusted_rate::text, margin_pct::text, source, as_of_date::text, fetched_at
       FROM exchange_rates
       WHERE asset = 'USD-EGP'
         AND source = 'daleelak'
         AND margin_pct = $1
         AND fetched_at > NOW() - INTERVAL '${CACHE_HOURS} hours'
       ORDER BY fetched_at DESC
       LIMIT 1`,
      [settings.marginPct],
    );

    if (cached.rows[0]) {
      return this.buildResponse(cached.rows[0], 'fresh');
    }

    // 2. الـ cache قديم أو الهامش اتغيّر — اجلب من Daleelak
    try {
      const freshRecord = await this.fetchAndStore(settings.marginPct);
      return this.buildResponse(freshRecord, 'fresh');
    } catch (err) {
      this.logger.error('Daleelak API fetch failed', err);

      // 3. Fallback: استخدم آخر سعر محفوظ حتى لو قديم
      const fallback = await this.db.query<{
        id: number;
        asset: string;
        rate: string;
        adjusted_rate: string;
        margin_pct: string;
        source: string;
        as_of_date: string;
        fetched_at: string;
      }>(
        `SELECT id, asset, rate::text, adjusted_rate::text, margin_pct::text, source, as_of_date::text, fetched_at
         FROM exchange_rates
         WHERE asset = 'USD-EGP'
         ORDER BY fetched_at DESC
         LIMIT 1`,
      );

      if (fallback.rows[0]) {
        const hours =
          (Date.now() - new Date(fallback.rows[0].fetched_at).getTime()) /
          3_600_000;
        return this.buildResponse(fallback.rows[0], 'stale', hours);
      }

      throw new ServiceUnavailableException(
        'سعر الصرف غير متاح حالياً — الرجاء المحاولة لاحقاً',
      );
    }
  }

  /* ─────────────────────────────────────────────────────────────
     تحويل مبلغ بالجنيه لدولار (التقريب دائماً لأعلى)
     formula: USD = ceil( EGP / adjustedRate )
  ───────────────────────────────────────────────────────────── */
  convertEgpToUsd(egpAmount: number, adjustedRate: number): number {
    if (adjustedRate <= 0) throw new Error('سعر الصرف يجب أن يكون أكبر من صفر');
    return Math.ceil(egpAmount / adjustedRate);
  }

  /* ─────────────────────────────────────────────────────────────
     تحويل مبلغ بالدولار لجنيه (للتقارير الموحدة)
  ───────────────────────────────────────────────────────────── */
  convertUsdToEgp(usdAmount: number, adjustedRate: number): number {
    return Math.round(usdAmount * adjustedRate * 100) / 100;
  }

  /* ─────────────────────────────────────────────────────────────
     تحديث يدوي (للمديرين) — يجلب من Daleelak ويلغي التثبيت اليدوي لو طلب التحديث
  ───────────────────────────────────────────────────────────── */
  async refresh(): Promise<CurrentRateResponse> {
    const settings = await this.getSettings();
    const record = await this.fetchAndStore(settings.marginPct);
    return this.buildResponse(record, 'fresh');
  }

  /* ─────────────────────────────────────────────────────────────
     Private: جلب السعر من Daleelak وتخزينه
  ───────────────────────────────────────────────────────────── */
  private async fetchAndStore(marginPct = DEFAULT_MARGIN_PCT): Promise<{
    id: number;
    asset: string;
    rate: string;
    adjusted_rate: string;
    margin_pct: string;
    source: string;
    as_of_date: string;
    fetched_at: string;
  }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let data: any;
    try {
      const res = await fetch(DALEELAK_URL, {
        signal: controller.signal,
        headers: { 'User-Agent': 'AltayebEMS/1.0' },
      });
      if (!res.ok) {
        throw new Error(`Daleelak HTTP ${res.status}`);
      }
      data = await res.json();
    } finally {
      clearTimeout(timer);
    }

    // استخرج benchmark.sell من أول asset
    const asset = data?.assets?.[0];
    if (!asset) throw new Error('بيانات Daleelak غير صالحة');

    const benchmarkSell: number = asset.benchmark?.sell;
    if (!benchmarkSell || benchmarkSell <= 0) {
      throw new Error('لم يُعثر على سعر البيع المرجعي من Daleelak');
    }

    const rate = Number(benchmarkSell.toFixed(4));
    const adjustedRate = Number((rate * (1 + marginPct / 100)).toFixed(4));
    const asOfDate: string = asset.asOf ?? new Date().toISOString().slice(0, 10);

    this.logger.log(
      `Daleelak rate: ${rate} EGP/USD → adjusted (${marginPct}%): ${adjustedRate}`,
    );

    const ins = await this.db.query<{
      id: number;
      asset: string;
      rate: string;
      adjusted_rate: string;
      margin_pct: string;
      source: string;
      as_of_date: string;
      fetched_at: string;
    }>(
      `INSERT INTO exchange_rates (asset, rate, adjusted_rate, margin_pct, source, as_of_date)
       VALUES ('USD-EGP', $1, $2, $3, 'daleelak', $4::date)
       RETURNING id, asset, rate::text, adjusted_rate::text, margin_pct::text,
                 source, as_of_date::text, fetched_at`,
      [rate, adjustedRate, marginPct, asOfDate],
    );

    return ins.rows[0];
  }

  /* ─────────────────────────────────────────────────────────────
     Private: بناء الـ response الموحد
  ───────────────────────────────────────────────────────────── */
  private buildResponse(
    row: {
      id: number;
      asset: string;
      rate: string;
      adjusted_rate: string;
      margin_pct: string;
      source: string;
      as_of_date: string;
      fetched_at: string;
    },
    freshness: 'fresh' | 'stale' | 'fallback',
    staleHours?: number,
  ): CurrentRateResponse {
    const record: ExchangeRateRecord = {
      id: row.id,
      asset: row.asset,
      rate: Number(row.rate),
      adjustedRate: Number(row.adjusted_rate),
      marginPct: Number(row.margin_pct),
      source: row.source,
      asOfDate: row.as_of_date,
      fetchedAt: String(row.fetched_at),
    };

    // مثال: 9000 ج.م بالسعر الحالي
    const exampleEgp = 9000;
    const exampleUsd = this.convertEgpToUsd(exampleEgp, record.adjustedRate);

    return {
      record,
      formula: `USD = ceil( EGP ÷ ${record.adjustedRate} ) [سعر مرجعي ${record.rate} × ${1 + record.marginPct / 100}]`,
      example: { egp: exampleEgp, usd: exampleUsd },
      freshness,
      ...(staleHours !== undefined && { staleHours: Math.round(staleHours) }),
    };
  }
}
