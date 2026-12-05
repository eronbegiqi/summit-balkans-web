'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Dialog, Input, Select } from '@cloudflare/kumo';
import { recordManualPayment } from '@/lib/actions/bookings';

const METHODS = [
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'CASH', label: 'Cash' },
  { value: 'OTHER', label: 'Other' },
];

/** Record money received outside the online checkout (bank transfer, cash…). */
export function PaymentDialog({
  bookingId,
  balance,
  open,
  onOpenChange,
}: {
  bookingId: number | null;
  balance: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'BANK_TRANSFER' | 'CASH' | 'OTHER'>('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [saving, startSave] = useTransition();

  useEffect(() => {
    if (open) {
      setAmount(balance > 0 ? String(balance) : '');
      setReference('');
      setError('');
    }
  }, [open, balance]);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const value = parseFloat(amount);
    if (!bookingId) return;
    if (!(value > 0)) return setError('Enter an amount above zero');
    startSave(async () => {
      try {
        await recordManualPayment(bookingId, value, method, reference.trim());
        toast.success(`€${value.toLocaleString('en-GB')} payment recorded`);
        onOpenChange(false);
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not record the payment');
      }
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <Dialog size="lg" className="p-6">
        <Dialog.Title className="text-lg font-semibold text-kumo-strong">Record a payment</Dialog.Title>
        <Dialog.Description className="mt-1 text-kumo-subtle">
          {balance > 0 ? `€${balance.toLocaleString('en-GB')} is still owed on this booking.` : 'This booking is fully paid.'}
        </Dialog.Description>
        <form onSubmit={save} className="mt-5 space-y-4">
          <Input
            label="Amount (€)"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError('');
            }}
            error={error || undefined}
            autoFocus
          />
          <Select label="Method" value={method} onValueChange={(v) => setMethod(v as typeof method)} items={METHODS} className="w-full">
            {METHODS.map((m) => (
              <Select.Option key={m.value} value={m.value}>
                {m.label}
              </Select.Option>
            ))}
          </Select>
          <Input label="Reference" description="Optional: bank reference or receipt number" value={reference} onChange={(e) => setReference(e.target.value)} />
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
              Record payment
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
