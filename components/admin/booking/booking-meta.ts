export type BadgeVariant = 'green' | 'orange' | 'red' | 'neutral' | 'blue' | 'purple';

export const BOOKING_STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  NEW: { label: 'New', variant: 'blue' },
  CONFIRMED: { label: 'Confirmed', variant: 'green' },
  PRE_TRIP: { label: 'Pre-trip', variant: 'purple' },
  IN_PROGRESS: { label: 'On trip', variant: 'orange' },
  COMPLETED: { label: 'Completed', variant: 'neutral' },
  CANCELLED: { label: 'Cancelled', variant: 'red' },
  REFUNDED: { label: 'Refunded', variant: 'neutral' },
};

export const PAYMENT_STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Unpaid', variant: 'orange' },
  DEPOSIT_PAID: { label: 'Deposit paid', variant: 'blue' },
  PAID: { label: 'Paid', variant: 'green' },
  PARTIALLY_REFUNDED: { label: 'Part refunded', variant: 'neutral' },
  REFUNDED: { label: 'Refunded', variant: 'neutral' },
  FAILED: { label: 'Failed', variant: 'red' },
};

export const BOOKING_SOURCE: Record<string, string> = {
  DIRECT: 'Website / direct',
  VIATOR: 'Viator',
  GETYOURGUIDE: 'GetYourGuide',
  OTHER: 'Other',
};

export const statusOptions = Object.entries(BOOKING_STATUS).map(([value, m]) => ({ value, label: m.label }));
export const paymentOptions = Object.entries(PAYMENT_STATUS).map(([value, m]) => ({ value, label: m.label }));
export const sourceOptions = Object.entries(BOOKING_SOURCE).map(([value, label]) => ({ value, label }));

/** Bookings in these states no longer hold seats or owe money. */
export const isClosed = (status: string) => status === 'CANCELLED' || status === 'REFUNDED';

/** Kumo's dot badges only take status colours: map our colour names onto them. */
export function dotVariant(v: BadgeVariant): 'success' | 'warning' | 'error' | 'neutral' {
  return v === 'green' ? 'success' : v === 'orange' ? 'warning' : v === 'red' ? 'error' : 'neutral';
}
