import type { AccountType } from '@/services/api/types'

export interface AccountTypeOption {
  value: AccountType
  title: string
  description: string
}

export const ACCOUNT_TYPES: AccountTypeOption[] = [
  {
    value: 'SHIPPER',
    title: 'فرستنده',
    description: 'بار می‌فرستم و می‌خواهم مسیر و تحویل را پیگیری کنم.',
  },
  {
    value: 'CARRIER',
    title: 'حمل‌کننده',
    description: 'بار می‌برم و می‌خواهم سفارش بگیرم و تسویه شوم.',
  },
]

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  SHIPPER: 'فرستنده',
  CARRIER: 'حمل‌کننده',
}

export const TERMS_VERSION = '2026-11-01'
