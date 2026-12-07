'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Dialog, DropdownMenu, Input, Select } from '@cloudflare/kumo';
import {
  CheckCircleIcon,
  CurrencyEurIcon,
  DotsThreeIcon,
  EnvelopeSimpleIcon,
  PencilSimpleIcon,
  ProhibitIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { confirmAndEmail, deleteBooking, updateBookingDetails, updateBookingStatus } from '@/lib/actions/bookings';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { BOOKING_STATUS, isClosed, sourceOptions, statusOptions } from './booking-meta';
import { EmailDialog, type EmailTemplate } from './email-dialog';
import { PaymentDialog } from './payment-dialog';

export type BookingSummary = {
  id: number;
  ref: string;
  status: string;
  adults: number;
  children: number;
  total: number;
  deposit: number;
  balance: number;
  paymentType: 'DEPOSIT' | 'FULL';
  source: string;
  daysToStart: number | null;
};

type Status = Parameters<typeof updateBookingStatus>[1];

/** Everything the team does to a booking, in one header bar. */
export function BookingActions({ booking }: { booking: BookingSummary }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState<EmailTemplate | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const closed = isClosed(booking.status);

  const suggestedEmail: EmailTemplate =
    booking.status === 'NEW'
      ? 'confirmation'
      : booking.status === 'COMPLETED'
        ? 'review_request'
        : booking.balance > 0
          ? 'payment_reminder'
          : 'pre_trip';

  function setStatus(next: string) {
    if (next === booking.status) return;
    if (next === 'CANCELLED') return setCancelOpen(true);
    start(async () => {
      try {
        await updateBookingStatus(booking.id, next as Status);
        toast.success(`Status set to ${BOOKING_STATUS[next]?.label ?? next}`);
        router.refresh();
      } catch {
        toast.error('Could not change the status');
      }
    });
  }

  function confirmEmail() {
    start(async () => {
      const res = await confirmAndEmail(booking.id);
      if (res.ok) toast.success(`Confirmed and emailed ${res.data.to}`);
      else toast.warning(`Confirmed, but the email was not sent: ${res.error}`);
      router.refresh();
    });
  }

  function cancel() {
    start(async () => {
      await updateBookingStatus(booking.id, 'CANCELLED');
      setCancelOpen(false);
      toast.success('Booking cancelled and seats freed');
      router.refresh();
    });
  }

  function remove() {
    start(async () => {
      try {
        await deleteBooking(booking.id, { redirect: false });
        toast.success(`Deleted ${booking.ref}`);
        router.push('/admin/bookings');
      } catch {
        toast.error('Could not delete this booking');
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Booking status" value={booking.status} onValueChange={(v) => setStatus(String(v))} items={statusOptions} disabled={pending} className="w-40">
        {statusOptions.map((o) => (
          <Select.Option key={o.value} value={o.value}>
            {o.label}
          </Select.Option>
        ))}
      </Select>

      {booking.status === 'NEW' && (
        <Button variant="primary" icon={<CheckCircleIcon />} loading={pending} onClick={confirmEmail}>
          Confirm & email
        </Button>
      )}
      <Button variant={booking.status === 'NEW' ? 'secondary' : 'primary'} icon={<EnvelopeSimpleIcon />} onClick={() => setEmail(suggestedEmail)}>
        Email
      </Button>
      <Button variant="secondary" icon={<CurrencyEurIcon />} onClick={() => setPayOpen(true)} disabled={closed}>
        Record payment
      </Button>

      <DropdownMenu>
        <DropdownMenu.Trigger render={<Button variant="secondary" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label="More actions" />} />
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item icon={PencilSimpleIcon} onClick={() => setEditOpen(true)}>
            Edit travellers & price…
          </DropdownMenu.Item>
          {!closed && booking.status !== 'COMPLETED' && (
            <DropdownMenu.Item icon={ProhibitIcon} onClick={() => setCancelOpen(true)}>
              Cancel booking…
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator />
          <DropdownMenu.Item icon={TrashIcon} variant="danger" onClick={() => setDeleteOpen(true)}>
            Delete…
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>

      <EmailDialog bookingId={booking.id} open={email !== null} initialTemplate={email ?? suggestedEmail} onOpenChange={(o) => !o && setEmail(null)} />
      <PaymentDialog bookingId={booking.id} balance={booking.balance} open={payOpen} onOpenChange={setPayOpen} />
      <EditDetailsDialog booking={booking} open={editOpen} onOpenChange={setEditOpen} />
      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={`Cancel ${booking.ref}?`}
        description="The booking stays on record as Cancelled and its seats go back on sale. Refunds and gear reservations are handled separately."
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        variant="danger"
        loading={pending}
        onConfirm={cancel}
      />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${booking.ref}?`}
        description="This removes the booking with its payments, gear reservations and history. It can't be undone. To keep a record, cancel it instead."
        confirmLabel="Delete booking"
        variant="danger"
        loading={pending}
        onConfirm={remove}
      />
    </div>
  );
}

function EditDetailsDialog({ booking, open, onOpenChange }: { booking: BookingSummary; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [form, setForm] = useState(() => toForm(booking));
  const [error, setError] = useState('');

  function toForm(b: BookingSummary) {
    return {
      adults: String(b.adults),
      children: String(b.children),
      total: String(b.total),
      deposit: String(b.deposit),
      paymentType: b.paymentType,
      source: b.source,
    };
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    start(async () => {
      const res = await updateBookingDetails(booking.id, {
        numAdults: parseInt(form.adults) || 0,
        numChildren: parseInt(form.children) || 0,
        totalEur: parseFloat(form.total) || 0,
        depositAmountEur: parseFloat(form.deposit) || 0,
        paymentType: form.paymentType,
        bookingSource: form.source as 'DIRECT',
      });
      if (!res.ok) return setError(res.error);
      toast.success('Booking updated');
      onOpenChange(false);
      router.refresh();
    });
  }

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (saving) return;
        if (o) {
          setForm(toForm(booking));
          setError('');
        }
        onOpenChange(o);
      }}
    >
      <Dialog size="lg" className="p-6">
        <Dialog.Title className="text-lg font-semibold text-kumo-strong">Edit {booking.ref}</Dialog.Title>
        <Dialog.Description className="mt-1 text-kumo-subtle">Seats on the departure are adjusted if the group size changes.</Dialog.Description>
        <form onSubmit={save} className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Adults" type="number" min="1" value={form.adults} onChange={set('adults')} />
            <Input label="Children" type="number" min="0" value={form.children} onChange={set('children')} />
            <Input label="Total (€)" type="number" min="0" step="0.01" value={form.total} onChange={set('total')} />
            <Input label="Deposit (€)" type="number" min="0" step="0.01" value={form.deposit} onChange={set('deposit')} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Payment plan"
              value={form.paymentType}
              onValueChange={(v) => setForm((f) => ({ ...f, paymentType: v as 'DEPOSIT' | 'FULL' }))}
              items={[
                { value: 'DEPOSIT', label: 'Deposit' },
                { value: 'FULL', label: 'Full' },
              ]}
              className="w-full"
            >
              <Select.Option value="DEPOSIT">Deposit</Select.Option>
              <Select.Option value="FULL">Full</Select.Option>
            </Select>
            <Select label="Source" value={form.source} onValueChange={(v) => setForm((f) => ({ ...f, source: String(v) }))} items={sourceOptions} className="w-full">
              {sourceOptions.map((s) => (
                <Select.Option key={s.value} value={s.value}>
                  {s.label}
                </Select.Option>
              ))}
            </Select>
          </div>
          {error && <p className="text-sm text-kumo-danger">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Dialog.Close
              disabled={saving}
              render={(props) => (
                <Button {...props} type="button" variant="secondary">
                  Cancel
                </Button>
              )}
            />
            <Button type="submit" variant="primary" loading={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
