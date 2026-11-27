export interface SalesInvoice {
  id: number;
  invoice_code: string;
  customer_id: number;
  customer_name: string;
  sales_order_id?: number;
  sales_order_code?: string;
  invoice_number: string;
  invoice_date: string;
  settlement_closing_date?: string | null;
  department_id?: number | null;
  department_name?: string | null;
  ledger_posting_mode?: 'immediate' | 'by_invoice' | string | null;
  invoice_type: string;
  tax_rate: number;
  invoice_amount: number;
  tax_amount: number;
  total_amount: number;
  status: string;
  review_status: string;
  settlement_mode?: 'summary' | 'detail' | string;
  notes?: string;
  created_at: string;
  updated_at?: string;
  created_by_name?: string;
  updated_by_name?: string;
  receivable_id?: number | null;
  receivable_code?: string | null;
  partner_tax_no?: string | null;
  partner_bank_info?: string | null;
  partner_address_phone?: string | null;
  capabilities?: Record<string, { allowed?: boolean; reason?: string }>;
  audit?: { phase?: string; [key: string]: unknown };
}

export interface SalesInvoiceListParams {
  skip?: number;
  limit?: number;
  status?: string;
  customer_id?: number;
  start_date?: string;
  end_date?: string;
  keyword?: string;
  invoice_code?: string;
  customer_name?: string;
  invoice_number?: string;
  review_status?: string;
  created_start_date?: string;
  created_end_date?: string;
  updated_start_date?: string;
  updated_end_date?: string;
  sort_field?: string;
  sort_order?: 'asc' | 'desc';
  settlement_mode?: 'summary' | 'detail' | '';
}
