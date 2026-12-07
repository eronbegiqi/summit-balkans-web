'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Select } from '@cloudflare/kumo';
import { LinkSimpleIcon } from '@phosphor-icons/react';
import { linkBookingDeparture } from '@/lib/actions/bookings';
import { formatDateRange } from '@/components/admin/list/format';

export type DepartureChoice = { id: number; tourId: number; tourTitle: string; start: string; end: string; spotsLeft: number };

const NONE = 'none';

/** Attach the booking to a scheduled departure (or move it to another one). */
export function DeparturePicker({
  bookingId,
  tourId,
  currentId,
  people,
  options,
}: {
  bookingId: number;
  tourId: number;
  currentId: number | null;
  people: number;
  options: DepartureChoice[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(currentId ? String(currentId) : NONE);
  const [saving, start] = useTransition();

  const items = useMemo(() => {
    // This tour's departures first, then the rest (in case the booking was saved against the wrong tour).
    const sorted = [...options].sort((a, b) => Number(b.tourId === tourId) - Number(a.tourId === tourId) || a.start.localeCompare(b.start));
    return [
      { value: NONE, label: 'Not linked to a departure' },
      ...sorted.map((d) => ({
        value: String(d.id),
        label: `${d.tourTitle} · ${formatDateRange(d.start, d.end)} · ${d.id === currentId ? 'current' : `${d.spotsLeft} left`}`,
        disabled: d.id !== currentId && d.spotsLeft < people,
      })),
    ];
  }, [options, tourId, currentId, people]);

  const changed = value !== (currentId ? String(currentId) : NONE);

  function save() {
    start(async () => {
      const res = await linkBookingDeparture(bookingId, value === NONE ? null : Number(value));
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(value === NONE ? 'Departure unlinked' : 'Departure linked, seats updated');
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1">
        <Select label="Departure" value={value} onValueChange={(v) => setValue(String(v ?? NONE))} items={items} className="w-full">
          {items.map((i) => (
            <Select.Option key={i.value} value={i.value} disabled={'disabled' in i ? i.disabled : false}>
              {i.label}
            </Select.Option>
          ))}
        </Select>
      </div>
      {changed && (
        <Button variant="primary" icon={<LinkSimpleIcon />} loading={saving} onClick={save}>
          Save
        </Button>
      )}
    </div>
  );
}
