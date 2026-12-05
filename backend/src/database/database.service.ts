import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, scryptSync } from 'crypto';
import { Pool, QueryResult, QueryResultRow } from 'pg';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool;

  constructor(private readonly configService: ConfigService) {
    const connectionString = this.configService.get<string>('DATABASE_URL');
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set');
    }

    this.pool = new Pool({
      connectionString,
      ssl: {
        rejectUnauthorized: false,
      },
      max: 10,
      idleTimeoutMillis: 30000,
    });
    this.pool.on('error', (err) => {
      console.error('Postgres pool error (ignored on idle client):', err.message);
    });
  }

  async onModuleInit(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS inventory_items (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        sku TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0,
        unit_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
        image_url TEXT,
        image_public_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE inventory_items
        ADD COLUMN IF NOT EXISTS image_url TEXT,
        ADD COLUMN IF NOT EXISTS image_public_id TEXT;

      CREATE TABLE IF NOT EXISTS media_assets (
        id SERIAL PRIMARY KEY,
        public_id TEXT NOT NULL UNIQUE,
        url TEXT NOT NULL,
        resource_type TEXT NOT NULL DEFAULT 'image',
        format TEXT,
        bytes INTEGER,
        file_hash TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE media_assets
        ADD COLUMN IF NOT EXISTS file_hash TEXT UNIQUE;

      CREATE TABLE IF NOT EXISTS showrooms (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        address TEXT NOT NULL,
        phone TEXT,
        secondary_phone TEXT,
        location_url TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE showrooms
        ADD COLUMN IF NOT EXISTS phone TEXT,
        ADD COLUMN IF NOT EXISTS secondary_phone TEXT,
        ADD COLUMN IF NOT EXISTS location_url TEXT,
        ADD COLUMN IF NOT EXISTS notes TEXT;

      CREATE TABLE IF NOT EXISTS showroom_documents (
        id SERIAL PRIMARY KEY,
        showroom_id INTEGER NOT NULL REFERENCES showrooms(id) ON DELETE CASCADE,
        doc_type TEXT NOT NULL DEFAULT 'عقد معرض',
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        public_id TEXT,
        format TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS company_profile (
        id SERIAL PRIMARY KEY,
        company_name TEXT NOT NULL DEFAULT 'شركة الطيب للأثاث المكتبي',
        commercial_register TEXT,
        tax_card TEXT,
        address TEXT,
        phone TEXT,
        email TEXT,
        website TEXT,
        notes TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS company_documents (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        doc_type TEXT NOT NULL DEFAULT 'مستند رسمي',
        url TEXT NOT NULL,
        public_id TEXT,
        format TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS product_categories (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        code_prefix TEXT NOT NULL UNIQUE,
        description TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        category_id INTEGER REFERENCES product_categories(id) ON DELETE SET NULL,
        product_code TEXT UNIQUE,
        name TEXT NOT NULL,
        category TEXT,
        base_price NUMERIC(12,2),
        image_url TEXT,
        image_public_id TEXT,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS category_id INTEGER REFERENCES product_categories(id) ON DELETE SET NULL;

      CREATE TABLE IF NOT EXISTS product_variants (
        id SERIAL PRIMARY KEY,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        sku TEXT,
        color TEXT,
        leather_color TEXT,
        length_cm NUMERIC(8,2),
        width_cm NUMERIC(8,2),
        height_cm NUMERIC(8,2),
        price NUMERIC(12,2) NOT NULL,
        image_url TEXT,
        image_public_id TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS product_bundles (
        id SERIAL PRIMARY KEY,
        category_id INTEGER REFERENCES product_categories(id) ON DELETE SET NULL,
        bundle_code TEXT UNIQUE,
        name TEXT NOT NULL,
        category TEXT,
        bundle_price NUMERIC(12,2) NOT NULL,
        image_url TEXT,
        image_public_id TEXT,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS product_bundle_variants (
        id SERIAL PRIMARY KEY,
        bundle_id INTEGER NOT NULL REFERENCES product_bundles(id) ON DELETE CASCADE,
        sku TEXT,
        title TEXT NOT NULL,
        bundle_price NUMERIC(12,2) NOT NULL,
        image_url TEXT,
        image_public_id TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS product_bundle_items (
        id SERIAL PRIMARY KEY,
        bundle_id INTEGER NOT NULL REFERENCES product_bundles(id) ON DELETE CASCADE,
        bundle_variant_id INTEGER REFERENCES product_bundle_variants(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        notes TEXT
      );

      ALTER TABLE product_bundle_items
        ADD COLUMN IF NOT EXISTS bundle_variant_id INTEGER REFERENCES product_bundle_variants(id) ON DELETE CASCADE;

      CREATE TABLE IF NOT EXISTS job_roles (
        id SERIAL PRIMARY KEY,
        role_key TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL,
        can_manage_employees BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_sales_only BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_customers BOOLEAN NOT NULL DEFAULT FALSE,
        can_view_all_customers BOOLEAN NOT NULL DEFAULT FALSE,
        can_transfer_customers BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_media BOOLEAN NOT NULL DEFAULT FALSE,
        can_view_system_status BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_evaluations BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_interviews BOOLEAN NOT NULL DEFAULT FALSE,
        can_view_catalog BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_products BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_categories BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_bundles BOOLEAN NOT NULL DEFAULT FALSE,
        can_view_inventory BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_stock BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_warehouses BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_company BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_showrooms BOOLEAN NOT NULL DEFAULT FALSE,
        can_manage_roles BOOLEAN NOT NULL DEFAULT FALSE,
        guide_salary_min NUMERIC(12,2),
        guide_salary_max NUMERIC(12,2),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE job_roles
        ADD COLUMN IF NOT EXISTS guide_salary_min NUMERIC(12,2),
        ADD COLUMN IF NOT EXISTS guide_salary_max NUMERIC(12,2),
        ADD COLUMN IF NOT EXISTS can_manage_evaluations BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_interviews BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_view_catalog BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_products BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_categories BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_bundles BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_view_inventory BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_stock BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_warehouses BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_company BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_showrooms BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_roles BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_manage_whatsapp_sessions BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS can_view_all_whatsapp_chats BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb;

      UPDATE job_roles
      SET can_manage_whatsapp_sessions = TRUE,
          can_view_all_whatsapp_chats = TRUE
      WHERE role_key IN ('gm', 'sales_manager')
        AND (can_manage_whatsapp_sessions = FALSE OR can_view_all_whatsapp_chats = FALSE);

      CREATE TABLE IF NOT EXISTS employees (
        id SERIAL PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL,
        role_key TEXT NOT NULL DEFAULT 'sales',
        department TEXT NOT NULL,
        showroom_id INTEGER REFERENCES showrooms(id) ON DELETE SET NULL,
        phone TEXT,
        email TEXT,
        avatar_url TEXT,
        avatar_public_id TEXT,
        cv_url TEXT,
        cv_public_id TEXT,
        contract_url TEXT,
        contract_public_id TEXT,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE employees
        ADD COLUMN IF NOT EXISTS employee_code TEXT UNIQUE,
        ADD COLUMN IF NOT EXISTS role_key TEXT NOT NULL DEFAULT 'sales',
        ADD COLUMN IF NOT EXISTS showroom_id INTEGER REFERENCES showrooms(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS phone TEXT,
        ADD COLUMN IF NOT EXISTS email TEXT,
        ADD COLUMN IF NOT EXISTS avatar_url TEXT,
        ADD COLUMN IF NOT EXISTS avatar_public_id TEXT,
        ADD COLUMN IF NOT EXISTS cv_url TEXT,
        ADD COLUMN IF NOT EXISTS cv_public_id TEXT,
        ADD COLUMN IF NOT EXISTS contract_url TEXT,
        ADD COLUMN IF NOT EXISTS contract_public_id TEXT;

      CREATE TABLE IF NOT EXISTS customers (
        id SERIAL PRIMARY KEY,
        customer_code TEXT UNIQUE,
        full_name TEXT NOT NULL,
        company_name TEXT,
        phone TEXT NOT NULL UNIQUE,
        email TEXT,
        address TEXT,
        status TEXT NOT NULL DEFAULT 'جديد',
        assigned_sales_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE customers
        ADD COLUMN IF NOT EXISTS customer_code TEXT UNIQUE,
        ADD COLUMN IF NOT EXISTS gender TEXT,
        ADD COLUMN IF NOT EXISTS avatar_url TEXT;

      CREATE TABLE IF NOT EXISTS customer_notes (
        id SERIAL PRIMARY KEY,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        author_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        note TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS customer_phones (
        id SERIAL PRIMARY KEY,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        phone TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL DEFAULT 'أساسي',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS customer_addresses (
        id SERIAL PRIMARY KEY,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        address TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT 'رئيسي',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS customer_documents (
        id SERIAL PRIMARY KEY,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        doc_type TEXT NOT NULL,
        title TEXT,
        url TEXT NOT NULL,
        public_id TEXT NOT NULL,
        format TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS employee_evaluations (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        evaluator_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        eval_date DATE NOT NULL DEFAULT CURRENT_DATE,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        daily_note TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS hr_interview_forms (
        id SERIAL PRIMARY KEY,
        public_token TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        target_role_key TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        theme_color TEXT NOT NULL DEFAULT 'indigo',
        submit_label TEXT NOT NULL DEFAULT 'إرسال طلب التوظيف',
        allow_cv_upload BOOLEAN NOT NULL DEFAULT FALSE,
        fields_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE employees
        ADD COLUMN IF NOT EXISTS job_level TEXT;

      ALTER TABLE hr_interview_forms
        ADD COLUMN IF NOT EXISTS theme_color TEXT NOT NULL DEFAULT 'indigo',
        ADD COLUMN IF NOT EXISTS submit_label TEXT NOT NULL DEFAULT 'إرسال طلب التوظيف',
        ADD COLUMN IF NOT EXISTS allow_cv_upload BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS form_type TEXT NOT NULL DEFAULT 'application',
        ADD COLUMN IF NOT EXISTS job_level TEXT;

      CREATE TABLE IF NOT EXISTS hr_candidates (
        id SERIAL PRIMARY KEY,
        full_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        email TEXT,
        target_role_key TEXT,
        job_level TEXT,
        interview_date DATE,
        status TEXT NOT NULL DEFAULT 'جديد',
        rating INTEGER,
        cv_url TEXT,
        cv_public_id TEXT,
        notes TEXT,
        form_id INTEGER REFERENCES hr_interview_forms(id) ON DELETE SET NULL,
        form_answers JSONB,
        interview_form_id INTEGER REFERENCES hr_interview_forms(id) ON DELETE SET NULL,
        interview_form_answers JSONB,
        hired_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE hr_candidates
        ADD COLUMN IF NOT EXISTS form_id INTEGER REFERENCES hr_interview_forms(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS form_answers JSONB,
        ADD COLUMN IF NOT EXISTS job_level TEXT,
        ADD COLUMN IF NOT EXISTS interview_form_id INTEGER REFERENCES hr_interview_forms(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS interview_form_answers JSONB,
        ADD COLUMN IF NOT EXISTS hired_employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL;

      CREATE TABLE IF NOT EXISTS portfolio_projects (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        client_name TEXT,
        location TEXT,
        project_date DATE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        bundle_id INTEGER REFERENCES product_bundles(id) ON DELETE SET NULL,
        invoice_id INTEGER REFERENCES sales_invoices(id) ON DELETE SET NULL,
        media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_featured BOOLEAN NOT NULL DEFAULT FALSE,
        is_published BOOLEAN NOT NULL DEFAULT TRUE,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS employee_whatsapp_sessions (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER NOT NULL UNIQUE REFERENCES employees(id) ON DELETE CASCADE,
        session_name TEXT NOT NULL UNIQUE,
        phone_number TEXT,
        status TEXT NOT NULL DEFAULT 'disconnected',
        qr_code TEXT,
        chatwoot_inbox_id INTEGER,
        chatwoot_agent_id INTEGER,
        last_connected_at TIMESTAMPTZ,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS whatsapp_messages (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        session_name TEXT NOT NULL,
        customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
        remote_jid TEXT NOT NULL,
        remote_phone TEXT NOT NULL,
        remote_name TEXT,
        direction TEXT NOT NULL,
        message_type TEXT NOT NULL DEFAULT 'text',
        body TEXT,
        media_url TEXT,
        waha_message_id TEXT,
        chatwoot_conversation_id INTEGER,
        chatwoot_message_id INTEGER,
        status TEXT NOT NULL DEFAULT 'sent',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE employee_whatsapp_sessions ADD COLUMN IF NOT EXISTS qr_code_data_url TEXT;
      ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS chat_id TEXT;
      ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS remote_jid TEXT;
      ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      ALTER TABLE whatsapp_messages ALTER COLUMN remote_jid DROP NOT NULL;

      DELETE FROM whatsapp_messages a
      USING whatsapp_messages b
      WHERE a.id > b.id
        AND a.waha_message_id IS NOT NULL
        AND a.waha_message_id = b.waha_message_id;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_messages_waha_id
        ON whatsapp_messages (waha_message_id)
        WHERE waha_message_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS whatsapp_sync_checkpoints (
        id SERIAL PRIMARY KEY,
        session_name TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        last_fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_message_id TEXT,
        sync_status TEXT NOT NULL DEFAULT 'idle',
        last_sync_error TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (session_name, chat_id)
      );

      CREATE TABLE IF NOT EXISTS whatsapp_outbox (
        id SERIAL PRIMARY KEY,
        message_id INTEGER NOT NULL UNIQUE REFERENCES whatsapp_messages(id) ON DELETE CASCADE,
        session_name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS whatsapp_calls (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        session_name TEXT NOT NULL,
        call_id TEXT NOT NULL UNIQUE,
        caller_id TEXT NOT NULL,
        phone_number TEXT,
        caller_name TEXT,
        customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
        call_type TEXT NOT NULL DEFAULT 'audio',
        is_group BOOLEAN NOT NULL DEFAULT FALSE,
        status TEXT NOT NULL DEFAULT 'received',
        called_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS whatsapp_quick_replies (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        is_shared BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS warehouses (
        id SERIAL PRIMARY KEY,
        code TEXT UNIQUE,
        name TEXT NOT NULL UNIQUE,
        address TEXT,
        phone TEXT,
        manager_name TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS warehouse_stocks (
        id SERIAL PRIMARY KEY,
        warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL DEFAULT 0,
        min_stock INTEGER NOT NULL DEFAULT 5,
        notes TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouse_product_variant
        ON warehouse_stocks (warehouse_id, product_id, COALESCE(variant_id, 0));

      CREATE TABLE IF NOT EXISTS stock_movements (
        id SERIAL PRIMARY KEY,
        warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        movement_type TEXT NOT NULL,
        quantity_delta INTEGER NOT NULL,
        previous_qty INTEGER NOT NULL,
        new_qty INTEGER NOT NULL,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sales_invoices (
        id SERIAL PRIMARY KEY,
        invoice_number TEXT NOT NULL UNIQUE,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
        employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
        deducted_from_stock BOOLEAN NOT NULL DEFAULT FALSE,
        invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
        delivery_date DATE,
        status TEXT NOT NULL DEFAULT 'confirmed',
        subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
        discount_type TEXT NOT NULL DEFAULT 'amount',
        discount_value NUMERIC(12,2) NOT NULL DEFAULT 0,
        discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
        tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        delivery_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
        total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        remaining_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE sales_invoices
        ADD COLUMN IF NOT EXISTS warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS deducted_from_stock BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS public_token TEXT UNIQUE,
        ADD COLUMN IF NOT EXISTS delivery_status TEXT NOT NULL DEFAULT 'pending',
        ADD COLUMN IF NOT EXISTS delivery_tracking_note TEXT,
        ADD COLUMN IF NOT EXISTS delivery_notes TEXT,
        ADD COLUMN IF NOT EXISTS delivery_attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS delivery_updated_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS delivery_updated_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS invoice_delivery_logs (
        id SERIAL PRIMARY KEY,
        invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        note TEXT,
        attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
        actor_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        actor_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS treasury_accounts (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        account_type TEXT NOT NULL DEFAULT 'cashbox',
        currency VARCHAR(3) NOT NULL DEFAULT 'EGP',
        balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
        notes TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS treasury_transactions (
        id SERIAL PRIMARY KEY,
        account_id INTEGER NOT NULL REFERENCES treasury_accounts(id) ON DELETE CASCADE,
        tx_type TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        amount NUMERIC(14, 2) NOT NULL,
        balance_after NUMERIC(14, 2) NOT NULL DEFAULT 0,
        tx_date DATE NOT NULL DEFAULT CURRENT_DATE,
        reference_type TEXT,
        reference_id INTEGER,
        employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        invoice_id INTEGER REFERENCES sales_invoices(id) ON DELETE SET NULL,
        description TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_by_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS employee_advances (
        id SERIAL PRIMARY KEY,
        advance_number TEXT NOT NULL UNIQUE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        treasury_account_id INTEGER REFERENCES treasury_accounts(id) ON DELETE SET NULL,
        amount NUMERIC(12, 2) NOT NULL,
        paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        remaining_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'approved',
        advance_date DATE NOT NULL DEFAULT CURRENT_DATE,
        due_date DATE,
        reason TEXT,
        notes TEXT,
        approved_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS employee_advance_repayments (
        id SERIAL PRIMARY KEY,
        advance_id INTEGER NOT NULL REFERENCES employee_advances(id) ON DELETE CASCADE,
        treasury_account_id INTEGER REFERENCES treasury_accounts(id) ON DELETE SET NULL,
        amount NUMERIC(12, 2) NOT NULL,
        repayment_date DATE NOT NULL DEFAULT CURRENT_DATE,
        method TEXT NOT NULL DEFAULT 'cash',
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      INSERT INTO treasury_accounts (name, account_type, currency, balance, notes)
      VALUES
        ('الخزنة الرئيسية (جنيه مصري)', 'cashbox', 'EGP', 0, 'الخزنة الافتراضية بالجنيه المصري'),
        ('خزنة الدولار ($)', 'cashbox', 'USD', 0, 'خزنة العملة الأجنبية')
      ON CONFLICT (name) DO NOTHING;

      CREATE TABLE IF NOT EXISTS sales_invoice_items (
        id SERIAL PRIMARY KEY,
        invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
        item_type TEXT NOT NULL,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        bundle_id INTEGER REFERENCES product_bundles(id) ON DELETE SET NULL,
        bundle_variant_id INTEGER REFERENCES product_bundle_variants(id) ON DELETE SET NULL,
        item_title TEXT NOT NULL,
        item_sku TEXT,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_price NUMERIC(12,2) NOT NULL DEFAULT 0,
        line_total NUMERIC(12,2) NOT NULL DEFAULT 0,
        is_custom_bundle BOOLEAN NOT NULL DEFAULT FALSE,
        custom_components JSONB
      );

      ALTER TABLE sales_invoice_items
        ADD COLUMN IF NOT EXISTS is_custom_bundle BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS custom_components JSONB;

      CREATE TABLE IF NOT EXISTS customer_feedbacks (
        id SERIAL PRIMARY KEY,
        invoice_id INTEGER NOT NULL UNIQUE REFERENCES sales_invoices(id) ON DELETE CASCADE,
        employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
        employee_rating INTEGER NOT NULL CHECK (employee_rating BETWEEN 1 AND 5),
        product_rating INTEGER NOT NULL CHECK (product_rating BETWEEN 1 AND 5),
        delivery_rating INTEGER NOT NULL CHECK (delivery_rating BETWEEN 1 AND 5),
        comment TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Meetings & Collaboration Module
      CREATE TABLE IF NOT EXISTS meetings (
        id SERIAL PRIMARY KEY,
        room_id TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT,
        meeting_type TEXT NOT NULL DEFAULT 'scheduled',
        recurrence_rule TEXT NOT NULL DEFAULT 'none',
        status TEXT NOT NULL DEFAULT 'scheduled',
        scheduled_at TIMESTAMPTZ,
        started_at TIMESTAMPTZ,
        ended_at TIMESTAMPTZ,
        duration_minutes INTEGER NOT NULL DEFAULT 60,
        department TEXT,
        access_type TEXT NOT NULL DEFAULT 'private',
        allow_recording BOOLEAN NOT NULL DEFAULT TRUE,
        created_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS meeting_participants (
        id SERIAL PRIMARY KEY,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'participant',
        is_muted BOOLEAN NOT NULL DEFAULT FALSE,
        joined_at TIMESTAMPTZ,
        left_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (meeting_id, employee_id)
      );

      CREATE TABLE IF NOT EXISTS meeting_attendance (
        id SERIAL PRIMARY KEY,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        first_joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_left_at TIMESTAMPTZ,
        total_duration_seconds INTEGER NOT NULL DEFAULT 0,
        join_count INTEGER NOT NULL DEFAULT 1,
        is_currently_in_room BOOLEAN NOT NULL DEFAULT TRUE,
        hr_approved BOOLEAN NOT NULL DEFAULT FALSE,
        hr_approved_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        hr_approved_at TIMESTAMPTZ,
        UNIQUE (meeting_id, employee_id)
      );

      CREATE TABLE IF NOT EXISTS meeting_recordings (
        id SERIAL PRIMARY KEY,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        file_url TEXT,
        public_id TEXT,
        file_size_bytes BIGINT NOT NULL DEFAULT 0,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'recording',
        department TEXT,
        started_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ended_at TIMESTAMPTZ,
        allowed_roles JSONB NOT NULL DEFAULT '["gm","hr","sales_manager","marketing_manager"]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS meeting_events (
        id SERIAL PRIMARY KEY,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        event_type TEXT NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS meeting_invitations (
        id SERIAL PRIMARY KEY,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        invited_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        notified_at TIMESTAMPTZ,
        responded_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (meeting_id, employee_id)
      );

      CREATE TABLE IF NOT EXISTS meeting_notes (
        id SERIAL PRIMARY KEY,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        author_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        title TEXT NOT NULL DEFAULT 'محضر الاجتماع',
        content TEXT NOT NULL DEFAULT '',
        action_items JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS meeting_settings (
        id INTEGER PRIMARY KEY DEFAULT 1,
        jitsi_server_url TEXT NOT NULL DEFAULT 'https://localhost:8443',
        jwt_app_id TEXT NOT NULL DEFAULT 'altayeb_meetings',
        default_allow_recording BOOLEAN NOT NULL DEFAULT TRUE,
        default_access_type TEXT NOT NULL DEFAULT 'private',
        require_jwt BOOLEAN NOT NULL DEFAULT TRUE,
        auto_notify_invites BOOLEAN NOT NULL DEFAULT TRUE,
        recording_storage_provider TEXT NOT NULL DEFAULT 'cloudinary',
        updated_by INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      INSERT INTO meeting_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
      UPDATE meeting_settings
      SET jitsi_server_url = 'https://localhost:8443'
      WHERE id = 1 AND jitsi_server_url = 'http://localhost:8440';
    `);

    const seedShowrooms = [
      { name: 'معرض المقطم', address: 'المقطم، شارع 9، القاهرة' },
      { name: 'معرض الأوتوستراد', address: 'طريق الأوتوستراد، المعادي، القاهرة' },
    ];

    for (const sr of seedShowrooms) {
      await this.pool.query(
        `INSERT INTO showrooms (name, address)
         VALUES ($1, $2)
         ON CONFLICT (name) DO NOTHING`,
        [sr.name, sr.address],
      );
    }

    const seedCategories = [
      { name: 'مكاتب', codePrefix: 'DSK', description: 'مكاتب مديرين وموظفين' },
      { name: 'كراسي', codePrefix: 'CHR', description: 'كراسي جلد وشبك ومؤتمرات' },
      { name: 'طاولات اجتماعات', codePrefix: 'TBL', description: 'طاولات اجتماعات وكونفرنس' },
      { name: 'كنب مكتبي', codePrefix: 'SOF', description: 'أطقم استقبال وانتظار' },
      { name: 'وحدات تخزين', codePrefix: 'STR', description: 'دواليب ووحدات أدراج' },
      { name: 'أطقم مكاتب', codePrefix: 'PKG', description: 'باكدجات وأطقم مكاتب متكاملة' },
    ];
    for (const cat of seedCategories) {
      await this.pool.query(
        `INSERT INTO product_categories (name, code_prefix, description)
         VALUES ($1, $2, $3)
         ON CONFLICT (name) DO NOTHING`,
        [cat.name, cat.codePrefix, cat.description],
      );
    }

    const seedRoles = [
      {
        roleKey: 'gm',
        label: 'المدير العام',
        canManageEmployees: true,
        canManageSalesOnly: false,
        canManageCustomers: true,
        canViewAllCustomers: true,
        canTransferCustomers: true,
        canManageMedia: true,
        canViewSystemStatus: true,
      },
      {
        roleKey: 'hr',
        label: 'مدير الموارد البشرية',
        canManageEmployees: true,
        canManageSalesOnly: false,
        canManageCustomers: false,
        canViewAllCustomers: false,
        canTransferCustomers: false,
        canManageMedia: false,
        canViewSystemStatus: false,
      },
      {
        roleKey: 'sales_manager',
        label: 'مدير المبيعات',
        canManageEmployees: true,
        canManageSalesOnly: true,
        canManageCustomers: true,
        canViewAllCustomers: true,
        canTransferCustomers: true,
        canManageMedia: false,
        canViewSystemStatus: false,
      },
      {
        roleKey: 'sales',
        label: 'موظف مبيعات',
        canManageEmployees: false,
        canManageSalesOnly: false,
        canManageCustomers: true,
        canViewAllCustomers: false,
        canTransferCustomers: false,
        canManageMedia: false,
        canViewSystemStatus: false,
      },
      {
        roleKey: 'production',
        label: 'الإنتاج',
        canManageEmployees: false,
        canManageSalesOnly: false,
        canManageCustomers: false,
        canViewAllCustomers: false,
        canTransferCustomers: false,
        canManageMedia: false,
        canViewSystemStatus: false,
      },
      {
        roleKey: 'marketing_manager',
        label: 'مدير التسويق',
        canManageEmployees: false,
        canManageSalesOnly: false,
        canManageCustomers: false,
        canViewAllCustomers: false,
        canTransferCustomers: false,
        canManageMedia: false,
        canViewSystemStatus: false,
      },
      {
        roleKey: 'marketing',
        label: 'التسويق',
        canManageEmployees: false,
        canManageSalesOnly: false,
        canManageCustomers: false,
        canViewAllCustomers: false,
        canTransferCustomers: false,
        canManageMedia: false,
        canViewSystemStatus: false,
      },
    ];

    for (const r of seedRoles) {
      await this.pool.query(
        `INSERT INTO job_roles (
           role_key, label, can_manage_employees, can_manage_sales_only,
           can_manage_customers, can_view_all_customers, can_transfer_customers,
           can_manage_media, can_view_system_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (role_key) DO NOTHING`,
        [
          r.roleKey,
          r.label,
          r.canManageEmployees,
          r.canManageSalesOnly,
          r.canManageCustomers,
          r.canViewAllCustomers,
          r.canTransferCustomers,
          r.canManageMedia,
          r.canViewSystemStatus,
        ],
      );
    }

    // Seed a sensible guide salary range for the built-in roles (only when unset).
    const seedSalaryRanges: Record<string, [number, number]> = {
      gm: [30000, 60000],
      hr: [12000, 25000],
      sales_manager: [15000, 30000],
      sales: [6000, 12000],
      production: [7000, 14000],
      marketing_manager: [12000, 25000],
      marketing: [6000, 12000],
    };
    for (const [roleKey, [min, max]] of Object.entries(seedSalaryRanges)) {
      await this.pool.query(
        `UPDATE job_roles
         SET guide_salary_min = $2,
             guide_salary_max = $3
         WHERE role_key = $1
           AND guide_salary_min IS NULL
           AND guide_salary_max IS NULL`,
        [roleKey, min, max],
      );
    }

    // Backfill new granular permission columns once if GM hasn't been initialized yet
    const gmRoleCheck = await this.pool.query<{ can_manage_roles: boolean }>(
      `SELECT can_manage_roles FROM job_roles WHERE role_key = 'gm' LIMIT 1`,
    );
    if (gmRoleCheck.rows[0] && !gmRoleCheck.rows[0].can_manage_roles) {
      await this.pool.query(`
        UPDATE job_roles SET
          can_manage_evaluations = TRUE, can_manage_interviews = TRUE,
          can_view_catalog = TRUE, can_manage_products = TRUE,
          can_manage_categories = TRUE, can_manage_bundles = TRUE,
          can_view_inventory = TRUE, can_manage_stock = TRUE,
          can_manage_warehouses = TRUE, can_manage_company = TRUE,
          can_manage_showrooms = TRUE, can_manage_roles = TRUE
        WHERE role_key = 'gm';

        UPDATE job_roles SET
          can_manage_evaluations = TRUE, can_manage_interviews = TRUE
        WHERE role_key = 'hr';

        UPDATE job_roles SET
          can_view_catalog = TRUE, can_manage_products = TRUE,
          can_manage_categories = TRUE, can_manage_bundles = TRUE,
          can_view_inventory = TRUE, can_manage_stock = TRUE
        WHERE role_key = 'production';

        UPDATE job_roles SET
          can_view_catalog = TRUE, can_view_inventory = TRUE
        WHERE role_key IN ('sales', 'sales_manager');
      `);
    }

    const showroomsRes = await this.pool.query<{ id: number; name: string }>(
      'SELECT id, name FROM showrooms ORDER BY id ASC',
    );
    const mokattamId =
      showroomsRes.rows.find((s) => s.name.includes('المقطم'))?.id ??
      showroomsRes.rows[0]?.id ??
      null;
    const autostradId =
      showroomsRes.rows.find((s) => s.name.includes('الأوتوستراد'))?.id ??
      mokattamId;

    const seedEmployees = [
      {
        username: 'admin',
        fullName: 'م. أحمد الطيب',
        role: 'المدير العام',
        roleKey: 'gm',
        department: 'معرض المقطم',
        showroomId: mokattamId,
        phone: '01000000001',
        email: 'gm@altayeb-furniture.com',
        password: 'Altayeb@2026',
      },
      {
        username: 'hr',
        fullName: 'منى عبد الرحمن',
        role: 'مدير الموارد البشرية',
        roleKey: 'hr',
        department: 'معرض المقطم',
        showroomId: mokattamId,
        phone: '01000000002',
        email: 'hr@altayeb-furniture.com',
        password: 'Hr@2026',
      },
      {
        username: 'sales_manager',
        fullName: 'أسامة عادل',
        role: 'مدير المبيعات',
        roleKey: 'sales_manager',
        department: 'معرض الأوتوستراد',
        showroomId: autostradId,
        phone: '01000000004',
        email: 'sales.manager@altayeb-furniture.com',
        password: 'Manager@2026',
      },
      {
        username: 'sales',
        fullName: 'سارة محمود',
        role: 'موظف مبيعات',
        roleKey: 'sales',
        department: 'معرض الأوتوستراد',
        showroomId: autostradId,
        phone: '01000000003',
        email: 'sales@altayeb-furniture.com',
        password: 'Sales@2026',
      },
    ];

    for (const emp of seedEmployees) {
      await this.pool.query(
        `INSERT INTO employees (username, full_name, role, role_key, department, showroom_id, phone, email, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (username) DO UPDATE
           SET role_key = EXCLUDED.role_key,
               role = EXCLUDED.role,
               showroom_id = COALESCE(employees.showroom_id, EXCLUDED.showroom_id)`,
        [
          emp.username,
          emp.fullName,
          emp.role,
          emp.roleKey,
          emp.department,
          emp.showroomId,
          emp.phone,
          emp.email,
          hashPassword(emp.password),
        ],
      );
    }

    // Backfill any existing employees without a showroom_id
    if (mokattamId) {
      await this.pool.query(
        `UPDATE employees
         SET showroom_id = $1,
             department = COALESCE(NULLIF(department, ''), 'معرض المقطم')
         WHERE showroom_id IS NULL`,
        [mokattamId],
      );
    }

    // Backfill employee_code for any employee missing one
    const missingEmpCodes = await this.pool.query<{
      id: number;
      role_key: string;
    }>('SELECT id, role_key FROM employees WHERE employee_code IS NULL ORDER BY id ASC');
    for (const row of missingEmpCodes.rows) {
      const prefix =
        row.role_key === 'gm'
          ? 'GM'
          : row.role_key === 'hr'
            ? 'HR'
            : row.role_key === 'sales_manager'
              ? 'SM'
              : 'S';
      const code = `${prefix}-${String(row.id).padStart(4, '0')}`;
      await this.pool.query(
        'UPDATE employees SET employee_code = $1 WHERE id = $2',
        [code, row.id],
      );
    }

    // Backfill customer_code for any customer missing one
    const missingCustCodes = await this.pool.query<{ id: number }>(
      'SELECT id FROM customers WHERE customer_code IS NULL ORDER BY id ASC',
    );
    for (const row of missingCustCodes.rows) {
      const code = `C-${String(row.id).padStart(4, '0')}`;
      await this.pool.query(
        'UPDATE customers SET customer_code = $1 WHERE id = $2',
        [code, row.id],
      );
    }

    // Notifications & per-employee preferences
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        recipient_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        actor_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        actor_name TEXT,
        type TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'system',
        priority TEXT NOT NULL DEFAULT 'normal',
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        action_url TEXT,
        entity_type TEXT,
        entity_id INTEGER,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        read_at TIMESTAMPTZ,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_recipient_feed
        ON notifications (recipient_id, is_archived, is_read, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_notifications_recipient_category
        ON notifications (recipient_id, category, created_at DESC);

      CREATE TABLE IF NOT EXISTS notification_preferences (
        employee_id INTEGER PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
        enable_sales BOOLEAN NOT NULL DEFAULT TRUE,
        enable_invoices BOOLEAN NOT NULL DEFAULT TRUE,
        enable_delivery BOOLEAN NOT NULL DEFAULT TRUE,
        enable_customers BOOLEAN NOT NULL DEFAULT TRUE,
        enable_inventory BOOLEAN NOT NULL DEFAULT TRUE,
        enable_hr BOOLEAN NOT NULL DEFAULT TRUE,
        enable_feedback BOOLEAN NOT NULL DEFAULT TRUE,
        enable_system BOOLEAN NOT NULL DEFAULT TRUE,
        sound_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        only_high_priority BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS quotations (
        id SERIAL PRIMARY KEY,
        quotation_number TEXT NOT NULL UNIQUE,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
        employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
        quotation_date DATE NOT NULL DEFAULT CURRENT_DATE,
        valid_until DATE,
        status TEXT NOT NULL DEFAULT 'draft',
        subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
        discount_type TEXT NOT NULL DEFAULT 'amount',
        discount_value NUMERIC(12, 2) NOT NULL DEFAULT 0,
        discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
        tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        delivery_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
        total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        notes TEXT,
        converted_invoice_id INTEGER REFERENCES sales_invoices(id) ON DELETE SET NULL,
        converted_at TIMESTAMPTZ,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS quotation_items (
        id SERIAL PRIMARY KEY,
        quotation_id INTEGER NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
        item_type TEXT NOT NULL,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        bundle_id INTEGER REFERENCES product_bundles(id) ON DELETE SET NULL,
        bundle_variant_id INTEGER REFERENCES product_bundle_variants(id) ON DELETE SET NULL,
        item_title TEXT NOT NULL,
        item_sku TEXT,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
        line_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
        is_custom_bundle BOOLEAN NOT NULL DEFAULT FALSE,
        custom_components JSONB
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        actor_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        actor_name TEXT,
        actor_username TEXT,
        actor_role TEXT,
        category TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id INTEGER,
        entity_label TEXT,
        summary TEXT NOT NULL,
        before_data JSONB,
        after_data JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_audit_logs_cat_created
        ON audit_logs (category, created_at DESC);

      CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
        ON audit_logs (actor_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS sales_targets (
        id SERIAL PRIMARY KEY,
        target_month TEXT NOT NULL,
        scope_type TEXT NOT NULL DEFAULT 'employee',
        employee_id INTEGER REFERENCES employees(id) ON DELETE CASCADE,
        showroom_id INTEGER REFERENCES showrooms(id) ON DELETE CASCADE,
        target_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 2.0,
        bonus_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.5,
        min_rating_for_bonus NUMERIC(3, 2) NOT NULL DEFAULT 4.0,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_targets_emp_month
        ON sales_targets (target_month, employee_id)
        WHERE scope_type = 'employee' AND employee_id IS NOT NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_targets_sr_month
        ON sales_targets (target_month, showroom_id)
        WHERE scope_type = 'showroom' AND showroom_id IS NOT NULL;

      ALTER TABLE sales_invoices
        ADD COLUMN IF NOT EXISTS next_due_date DATE,
        ADD COLUMN IF NOT EXISTS returned_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS invoice_payments (
        id SERIAL PRIMARY KEY,
        receipt_number TEXT NOT NULL UNIQUE,
        invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
        amount NUMERIC(12, 2) NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
        next_due_date DATE,
        reference_number TEXT,
        receipt_url TEXT,
        receipt_public_id TEXT,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sales_returns (
        id SERIAL PRIMARY KEY,
        return_number TEXT NOT NULL UNIQUE,
        invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE RESTRICT,
        customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
        employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        return_type TEXT NOT NULL DEFAULT 'return',
        warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
        restocked BOOLEAN NOT NULL DEFAULT FALSE,
        refund_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        reason TEXT,
        return_date DATE NOT NULL DEFAULT CURRENT_DATE,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sales_return_items (
        id SERIAL PRIMARY KEY,
        return_id INTEGER NOT NULL REFERENCES sales_returns(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        item_title TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
        line_total NUMERIC(12, 2) NOT NULL DEFAULT 0
      );

      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0;

      ALTER TABLE product_variants
        ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0;

      ALTER TABLE sales_invoice_items
        ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0;

      ALTER TABLE product_bundles
        ADD COLUMN IF NOT EXISTS cost_mode TEXT NOT NULL DEFAULT 'auto',
        ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0;

      ALTER TABLE product_bundle_variants
        ADD COLUMN IF NOT EXISTS cost_mode TEXT NOT NULL DEFAULT 'auto',
        ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS suppliers (
        id SERIAL PRIMARY KEY,
        supplier_code TEXT UNIQUE,
        name TEXT NOT NULL,
        company_name TEXT,
        phone TEXT,
        email TEXT,
        address TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS purchase_invoices (
        id SERIAL PRIMARY KEY,
        purchase_number TEXT NOT NULL UNIQUE,
        supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
        warehouse_id INTEGER REFERENCES warehouses(id) ON DELETE SET NULL,
        purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
        total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        received_to_stock BOOLEAN NOT NULL DEFAULT FALSE,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS purchase_invoice_items (
        id SERIAL PRIMARY KEY,
        purchase_id INTEGER NOT NULL REFERENCES purchase_invoices(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        item_title TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
        line_total NUMERIC(12, 2) NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS stock_transfers (
        id SERIAL PRIMARY KEY,
        transfer_number TEXT NOT NULL UNIQUE,
        from_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
        to_warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
        status TEXT NOT NULL DEFAULT 'dispatched',
        dispatched_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        dispatched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        received_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        received_at TIMESTAMPTZ,
        notes TEXT
      );

      CREATE TABLE IF NOT EXISTS stock_transfer_items (
        id SERIAL PRIMARY KEY,
        transfer_id INTEGER NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
        variant_id INTEGER REFERENCES product_variants(id) ON DELETE SET NULL,
        item_title TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1
      );

      ALTER TABLE products
        ADD COLUMN IF NOT EXISTS public_token TEXT UNIQUE,
        ADD COLUMN IF NOT EXISTS qr_scan_count INTEGER NOT NULL DEFAULT 0;

      ALTER TABLE product_bundles
        ADD COLUMN IF NOT EXISTS public_token TEXT UNIQUE,
        ADD COLUMN IF NOT EXISTS qr_scan_count INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS qr_scan_logs (
        id SERIAL PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id INTEGER NOT NULL,
        variant_sku TEXT,
        visitor_key TEXT NOT NULL,
        scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_qr_scan_logs_dedupe
        ON qr_scan_logs (entity_type, entity_id, visitor_key, scanned_at DESC);

      /* ═══════════════════════════════════════════════════════════
         PHASE: USD CURRENCY SUPPORT
         ═══════════════════════════════════════════════════════════ */

      /* جدول سعر الصرف — يخزّن السعر المجلوب من Daleelak API */
      CREATE TABLE IF NOT EXISTS exchange_rates (
        id            SERIAL PRIMARY KEY,
        asset         VARCHAR(20)    NOT NULL DEFAULT 'USD-EGP',
        rate          NUMERIC(10,4)  NOT NULL,          -- benchmark.sell من API
        adjusted_rate NUMERIC(10,4)  NOT NULL,          -- rate × 1.10 (مع هامش الأمان)
        margin_pct    NUMERIC(5,2)   NOT NULL DEFAULT 10.00,
        source        VARCHAR(100)   NOT NULL DEFAULT 'daleelak',
        as_of_date    DATE           NOT NULL,          -- asOf من API
        fetched_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_exchange_rates_asset_date
        ON exchange_rates (asset, as_of_date DESC, fetched_at DESC);

      /* إعدادات سعر الصرف (هامش الأمان وسعر يدوي اختياري) */
      CREATE TABLE IF NOT EXISTS exchange_rate_settings (
        id          INTEGER PRIMARY KEY DEFAULT 1,
        margin_pct  NUMERIC(5,2)   NOT NULL DEFAULT 10.00,
        manual_rate NUMERIC(12,4),
        updated_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
      );
      INSERT INTO exchange_rate_settings (id, margin_pct, manual_rate)
      VALUES (1, 10.00, NULL)
      ON CONFLICT (id) DO NOTHING;

      /* إضافة أعمدة العملة لجدول الفواتير */
      ALTER TABLE sales_invoices
        ADD COLUMN IF NOT EXISTS currency          VARCHAR(3)    NOT NULL DEFAULT 'EGP',
        ADD COLUMN IF NOT EXISTS exchange_rate_id  INTEGER REFERENCES exchange_rates(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS rate_snapshot     NUMERIC(10,4),
        ADD COLUMN IF NOT EXISTS total_amount_egp  NUMERIC(14,2);

      /* إضافة أعمدة العملة لجدول عروض الأسعار */
      ALTER TABLE quotations
        ADD COLUMN IF NOT EXISTS currency          VARCHAR(3)    NOT NULL DEFAULT 'EGP',
        ADD COLUMN IF NOT EXISTS exchange_rate_id  INTEGER REFERENCES exchange_rates(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS rate_snapshot     NUMERIC(10,4),
        ADD COLUMN IF NOT EXISTS total_amount_egp  NUMERIC(14,2);

      /* index سريع للبحث بالعملة */
      CREATE INDEX IF NOT EXISTS idx_sales_invoices_currency ON sales_invoices (currency);
      CREATE INDEX IF NOT EXISTS idx_quotations_currency     ON quotations (currency);

      /* ═══════════════════════════════════════════════════════════
         PHASE: PAYROLL, SALARIES, PENALTIES & DEDUCTIONS
         ═══════════════════════════════════════════════════════════ */

      /* الراتب الأساسي والبدلات لكل موظف */
      ALTER TABLE employees
        ADD COLUMN IF NOT EXISTS base_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS salary_allowances NUMERIC(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS salary_notes TEXT,
        ADD COLUMN IF NOT EXISTS hire_date DATE;

      /* الجزاءات والخصومات والمكافآت الشهرية على الموظفين */
      CREATE TABLE IF NOT EXISTS employee_salary_adjustments (
        id SERIAL PRIMARY KEY,
        adjustment_number TEXT NOT NULL UNIQUE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        kind TEXT NOT NULL DEFAULT 'deduction',
        category TEXT,
        title TEXT NOT NULL,
        amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
        adjustment_date DATE NOT NULL DEFAULT CURRENT_DATE,
        apply_month TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        reason TEXT,
        notes TEXT,
        payroll_id INTEGER,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_salary_adjustments_employee
        ON employee_salary_adjustments (employee_id, apply_month);
      CREATE INDEX IF NOT EXISTS idx_salary_adjustments_period
        ON employee_salary_adjustments (apply_month, status);

      /* مسير الرواتب الشهري لكل موظف */
      CREATE TABLE IF NOT EXISTS employee_payrolls (
        id SERIAL PRIMARY KEY,
        payroll_number TEXT NOT NULL UNIQUE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        period TEXT NOT NULL,
        base_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
        allowances NUMERIC(12, 2) NOT NULL DEFAULT 0,
        bonuses NUMERIC(12, 2) NOT NULL DEFAULT 0,
        deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
        advance_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
        manual_bonus NUMERIC(12, 2) NOT NULL DEFAULT 0,
        manual_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0,
        gross_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
        net_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'draft',
        treasury_account_id INTEGER REFERENCES treasury_accounts(id) ON DELETE SET NULL,
        notes TEXT,
        paid_at TIMESTAMPTZ,
        approved_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (employee_id, period)
      );

      CREATE INDEX IF NOT EXISTS idx_employee_payrolls_period
        ON employee_payrolls (period, status);

      /* تفاصيل بنود مسير الراتب (بدلات / خصومات / سلف / إضافات يدوية) */
      CREATE TABLE IF NOT EXISTS employee_payroll_lines (
        id SERIAL PRIMARY KEY,
        payroll_id INTEGER NOT NULL REFERENCES employee_payrolls(id) ON DELETE CASCADE,
        line_type TEXT NOT NULL,
        reference_type TEXT,
        reference_id INTEGER,
        title TEXT NOT NULL,
        amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
        is_manual BOOLEAN NOT NULL DEFAULT FALSE
      );

      CREATE INDEX IF NOT EXISTS idx_payroll_lines_payroll
        ON employee_payroll_lines (payroll_id);

      ALTER TABLE employee_salary_adjustments
        ADD COLUMN IF NOT EXISTS payroll_id INTEGER;

      ALTER TABLE employee_advance_repayments
        ADD COLUMN IF NOT EXISTS payroll_id INTEGER;

      /* ==================================================================
         PHASE: ATTENDANCE, WEEKLY HOLIDAYS & LEAVE REQUESTS
         ================================================================== */

      /* إعدادات الحضور والرواتب على مستوى الشركة */
      CREATE TABLE IF NOT EXISTS hr_settings (
        id INTEGER PRIMARY KEY DEFAULT 1,
        monthly_work_days INTEGER NOT NULL DEFAULT 26
          CHECK (monthly_work_days BETWEEN 1 AND 31),
        weekly_holidays INTEGER[] NOT NULL DEFAULT ARRAY[5]::INTEGER[],
        absence_multiplier NUMERIC(4, 2) NOT NULL DEFAULT 1,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      INSERT INTO hr_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

      /* طلبات الإجازات (مدفوعة / بدون أجر / مرضية) */
      CREATE TABLE IF NOT EXISTS employee_leave_requests (
        id SERIAL PRIMARY KEY,
        request_number TEXT NOT NULL UNIQUE,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        leave_type TEXT NOT NULL DEFAULT 'paid',
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        days_count INTEGER NOT NULL DEFAULT 1,
        reason TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        decision_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        decision_at TIMESTAMPTZ,
        decision_notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CHECK (end_date >= start_date)
      );

      CREATE INDEX IF NOT EXISTS idx_leave_requests_employee
        ON employee_leave_requests (employee_id, start_date, status);
      CREATE INDEX IF NOT EXISTS idx_leave_requests_status
        ON employee_leave_requests (status, start_date);

      /* سجل الحضور والغياب اليومي */
      CREATE TABLE IF NOT EXISTS employee_attendance (
        id SERIAL PRIMARY KEY,
        employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        attendance_date DATE NOT NULL,
        status TEXT NOT NULL DEFAULT 'present',
        check_in TIME,
        check_out TIME,
        late_minutes INTEGER NOT NULL DEFAULT 0,
        leave_request_id INTEGER REFERENCES employee_leave_requests(id) ON DELETE SET NULL,
        notes TEXT,
        created_by_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (employee_id, attendance_date)
      );

      CREATE INDEX IF NOT EXISTS idx_employee_attendance_month
        ON employee_attendance (attendance_date, status);
      CREATE INDEX IF NOT EXISTS idx_employee_attendance_employee
        ON employee_attendance (employee_id, attendance_date);

      /* أعمدة الحضور والغياب في مسير الرواتب */
      ALTER TABLE employee_payrolls
        ADD COLUMN IF NOT EXISTS work_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS daily_rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS present_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS absent_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS paid_leave_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS unpaid_leave_days INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS attendance_deduction NUMERIC(12, 2) NOT NULL DEFAULT 0;
    `);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  async healthCheck(): Promise<{
    connected: boolean;
    database: string;
    serverTime: string;
  }> {
    const result = await this.pool.query<{
      db_name: string;
      now: Date;
    }>('SELECT current_database() AS db_name, NOW() AS now');

    const row = result.rows[0];
    return {
      connected: true,
      database: row.db_name,
      serverTime: row.now.toISOString(),
    };
  }
}
