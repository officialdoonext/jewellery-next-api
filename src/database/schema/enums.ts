import { pgEnum } from 'drizzle-orm/pg-core';

export const tenantStatusEnum = pgEnum('tenant_status', [
  'PENDING_ONBOARDING',
  'TRIAL',
  'ACTIVE',
  'SUSPENDED',
  'CANCELLED',
]);

export const branchTypeEnum = pgEnum('branch_type', ['MAIN', 'RETAIL', 'LOAN_CENTER', 'WAREHOUSE']);

export const userStatusEnum = pgEnum('user_status', ['INVITED', 'ACTIVE', 'SUSPENDED']);

export const membershipStatusEnum = pgEnum('membership_status', ['INVITED', 'ACTIVE', 'SUSPENDED']);

export const roleScopeEnum = pgEnum('role_scope', ['PLATFORM', 'TENANT']);

export const permissionActionEnum = pgEnum('permission_action', [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'cancel',
  'export',
  'print',
]);

export const billingCycleEnum = pgEnum('billing_cycle', ['MONTHLY', 'YEARLY']);

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'TRIAL',
  'ACTIVE',
  'PAST_DUE',
  'CANCELLED',
  'EXPIRED',
]);

export const subscriptionPaymentStatusEnum = pgEnum('subscription_payment_status', [
  'PENDING',
  'SUCCEEDED',
  'FAILED',
  'REFUNDED',
]);

export const invitationStatusEnum = pgEnum('invitation_status', [
  'PENDING',
  'ACCEPTED',
  'REVOKED',
  'EXPIRED',
]);

export const loginEventTypeEnum = pgEnum('login_event_type', [
  'REGISTER',
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGOUT',
  'TOKEN_REFRESH',
  'MFA_ENROLLED',
  'MFA_VERIFIED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_COMPLETED',
  'SESSION_REVOKED',
]);

export const subscriptionInvoiceStatusEnum = pgEnum('subscription_invoice_status', [
  'DRAFT',
  'OPEN',
  'PAID',
  'VOID',
  'UNCOLLECTIBLE',
]);

export const webhookEventStatusEnum = pgEnum('webhook_event_status', [
  'RECEIVED',
  'PROCESSED',
  'IGNORED',
  'FAILED',
]);

export const supportTicketCategoryEnum = pgEnum('support_ticket_category', [
  'BILLING',
  'TECHNICAL',
  'ONBOARDING',
  'SECURITY',
  'FEATURE_REQUEST',
  'OTHER',
]);

export const supportTicketPriorityEnum = pgEnum('support_ticket_priority', [
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
]);

export const supportTicketStatusEnum = pgEnum('support_ticket_status', [
  'OPEN',
  'IN_PROGRESS',
  'WAITING_ON_TENANT',
  'RESOLVED',
  'CLOSED',
]);

export const categoryStatusEnum = pgEnum('category_status', ['ACTIVE', 'ARCHIVED']);

export const productStatusEnum = pgEnum('product_status', [
  'DRAFT',
  'ACTIVE',
  'ARCHIVED',
  'DISCONTINUED',
]);

export const pricingMethodEnum = pgEnum('pricing_method', [
  'WEIGHT_BASED',
  'FIXED_MRP',
  'STONE_PLUS_METAL',
  'RATE_ON_WEIGHT',
]);

export const makingChargeTypeEnum = pgEnum('making_charge_type', [
  'PER_GRAM',
  'PERCENTAGE',
  'FIXED',
]);

export const barcodeFormatEnum = pgEnum('barcode_format', ['CODE128', 'EAN13', 'QR', 'CUSTOM']);

export const barcodeStatusEnum = pgEnum('barcode_status', ['ACTIVE', 'REPLACED', 'VOID', 'SOLD']);

export const rateStatusEnum = pgEnum('rate_status', ['PENDING_APPROVAL', 'APPROVED', 'SUPERSEDED']);

export const warehouseTypeEnum = pgEnum('warehouse_type', [
  'VAULT',
  'SHOWROOM_SAFE',
  'MAIN_STORAGE',
  'TRANSIT',
]);

export const inventoryMovementTypeEnum = pgEnum('inventory_movement_type', [
  'OPENING',
  'INWARD',
  'OUTWARD',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'RESERVATION',
  'RELEASE_RESERVATION',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'AUDIT_ADJUSTMENT',
]);

export const stockTransferStatusEnum = pgEnum('stock_transfer_status', [
  'REQUESTED',
  'APPROVED',
  'DISPATCHED',
  'IN_TRANSIT',
  'RECEIVED',
  'REJECTED',
  'CANCELLED',
]);

export const stockAdjustmentTypeEnum = pgEnum('stock_adjustment_type', ['INCREASE', 'DECREASE']);

export const stockAdjustmentStatusEnum = pgEnum('stock_adjustment_status', [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
]);

export const stockAuditStatusEnum = pgEnum('stock_audit_status', [
  'IN_PROGRESS',
  'COMPLETED',
  'APPROVED',
]);

export const customerStatusEnum = pgEnum('customer_status', ['ACTIVE', 'INACTIVE', 'BLOCKED']);

export const customerAddressTypeEnum = pgEnum('customer_address_type', [
  'BILLING',
  'SHIPPING',
  'RESIDENTIAL',
  'OFFICE',
]);

export const customerDocumentTypeEnum = pgEnum('customer_document_type', [
  'KYC_ID',
  'GST_CERTIFICATE',
  'PAN_REF',
  'PASSPORT_REF',
  'OTHER',
]);

export const invoiceSequenceDocTypeEnum = pgEnum('invoice_sequence_doc_type', [
  'INVOICE',
  'ORDER',
  'QUOTATION',
  'RETURN',
  'EXCHANGE',
  'PAYMENT_RECEIPT',
  'REFUND',
]);

export const invoiceStatusEnum = pgEnum('invoice_status', ['DRAFT', 'CONFIRMED', 'CANCELLED']);

export const invoicePaymentStatusEnum = pgEnum('invoice_payment_status', [
  'UNPAID',
  'PARTIALLY_PAID',
  'PAID',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
]);

export const paymentMethodEnum = pgEnum('payment_method', [
  'CASH',
  'UPI',
  'CARD',
  'BANK_TRANSFER',
  'CHEQUE',
  'ADVANCE_ADJUSTMENT',
  'EXCHANGE_CREDIT',
]);

export const paymentStatusEnum = pgEnum('payment_status', [
  'PENDING_VERIFICATION',
  'VERIFIED',
  'FAILED',
  'REFUNDED',
  'VOIDED',
]);

export const paymentTransactionTypeEnum = pgEnum('payment_transaction_type', [
  'PAYMENT',
  'ADVANCE',
  'REFUND',
  'REVERSAL',
]);

export const orderStatusEnum = pgEnum('order_status', [
  'PENDING',
  'CONFIRMED',
  'IN_PRODUCTION',
  'READY',
  'DELIVERED',
  'CANCELLED',
]);

export const quotationStatusEnum = pgEnum('quotation_status', [
  'DRAFT',
  'SENT',
  'ACCEPTED',
  'CONVERTED',
  'EXPIRED',
  'CANCELLED',
]);

export const salesReturnStatusEnum = pgEnum('sales_return_status', [
  'PENDING_INSPECTION',
  'INSPECTED_PASSED',
  'INSPECTED_FAILED',
  'APPROVED',
  'REJECTED',
  'COMPLETED',
]);

export const exchangeStatusEnum = pgEnum('exchange_status', ['PENDING', 'COMPLETED', 'CANCELLED']);

export const refundStatusEnum = pgEnum('refund_status', [
  'PENDING_APPROVAL',
  'APPROVED',
  'PROCESSED',
  'REJECTED',
  'FAILED',
]);

export const wastageTypeEnum = pgEnum('wastage_type', [
  'PERCENTAGE',
  'FIXED_GRAMS',
  'FIXED_AMOUNT',
]);
