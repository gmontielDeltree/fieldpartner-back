import { Prisma } from '@prisma/client';

/** Controlled response shape for purchase-orders, with the lines in the order they were entered. */
export const PURCHASE_ORDER_SELECT = {
  id: true,
  accountId: true,
  orderNumber: true,
  businessId: true,
  businessName: true,
  businessLogo: true,
  address: true,
  locality: true,
  zipCode: true,
  countryCode: true,
  contact: true,
  commercialTerms: true,
  subtotal: true,
  taxPercentage: true,
  taxValue: true,
  otherPercentage: true,
  otherValue: true,
  totalValue: true,
  sent: true,
  creationDate: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: { id: true, inputId: true, supplyAmount: true, unitMeasurement: true, unitPrice: true },
    orderBy: { createdAt: 'asc' },
  },
} as const satisfies Prisma.PurchaseOrderSelect;

export type PurchaseOrderDto = Prisma.PurchaseOrderGetPayload<{ select: typeof PURCHASE_ORDER_SELECT }>;
