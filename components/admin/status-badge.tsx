import { Badge, type BadgeVariant } from '@cloudflare/kumo';
import { cn } from '@/lib/utils';

type Variant = 'blue' | 'green' | 'yellow' | 'red' | 'gray' | 'purple' | 'orange';

const statusMap: Record<string, Variant> = {
  // Booking status
  NEW: 'blue',
  CONFIRMED: 'green',
  PRE_TRIP: 'purple',
  IN_PROGRESS: 'orange',
  COMPLETED: 'green',
  CANCELLED: 'red',
  REFUNDED: 'gray',
  // Payment status
  PENDING: 'yellow',
  DEPOSIT_PAID: 'blue',
  PAID: 'green',
  PARTIALLY_REFUNDED: 'orange',
  FAILED: 'red',
  // Departure status
  AVAILABLE: 'green',
  LIMITED: 'yellow',
  SOLD_OUT: 'red',
  EXPIRED: 'gray',
  // Inquiry status (IN_PROGRESS already defined above)
  REPLIED: 'green',
  CLOSED: 'gray',
  SPAM: 'red',
  // Gear unit status
  RENTED: 'blue',
  MAINTENANCE: 'yellow',
  RETIRED: 'gray',
  // Gear rental status
  RESERVED: 'blue',
  CHECKED_OUT: 'orange',
  RETURNED: 'green',
  LATE: 'red',
  DAMAGED: 'red',
  LOST: 'red',
};

// Kumo badge colours for each semantic variant.
const kumoVariant: Record<Variant, BadgeVariant> = {
  blue: 'blue',
  green: 'green',
  yellow: 'warning',
  red: 'red',
  gray: 'neutral',
  purple: 'purple',
  orange: 'orange',
};

type Props = {
  status: string;
  className?: string;
};

export function StatusBadge({ status, className }: Props) {
  if (!status) return null;
  const variant = statusMap[status] ?? 'gray';
  const label = status.replace(/_/g, ' ').toLowerCase();
  return (
    <Badge variant={kumoVariant[variant]} className={cn('capitalize', className)}>
      {label}
    </Badge>
  );
}
