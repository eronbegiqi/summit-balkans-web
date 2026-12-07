'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Banner, Button, Dialog, Input, InputArea, Select } from '@cloudflare/kumo';
import { createInquiry, updateInquiry, type InquiryInput } from '@/lib/actions/inquiries';

export const INQUIRY_TYPES = [
  { value: 'CONTACT', label: 'General question' },
  { value: 'PRIVATE_TRIP', label: 'Private trip' },
  { value: 'TRIP_ALERT', label: 'Trip alert' },
  { value: 'GEAR_RENTAL', label: 'Gear rental' },
  { value: 'PRESS', label: 'Press' },
];

export type InquiryFormValues = {
  id?: number;
  type: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  groupSize: string;
  preferredDatesStart: string;
};

const EMPTY: InquiryFormValues = { type: 'CONTACT', name: '', email: '', phone: '', subject: '', message: '', groupSize: '', preferredDatesStart: '' };

/** Log an inquiry taken by phone or WhatsApp, or fix one that came from the site. */
export function InquiryDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial?: InquiryFormValues | null }) {
  const router = useRouter();
  const [form, setForm] = useState(initial ?? EMPTY);
  const [error, setError] = useState('');
  const [saving, start] = useTransition();
  const editing = Boolean(initial?.id);

  useEffect(() => {
    if (open) {
      setForm(initial ?? EMPTY);
      setError('');
    }
  }, [open, initial]);

  const set = (key: keyof InquiryFormValues) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const payload: InquiryInput = {
      type: form.type as InquiryInput['type'],
      name: form.name,
      email: form.email,
      phone: form.phone,
      subject: form.subject,
      message: form.message,
      groupSize: form.groupSize ? parseInt(form.groupSize) : null,
      preferredDatesStart: form.preferredDatesStart || null,
    };
    start(async () => {
      const res = initial?.id ? await updateInquiry(initial.id, payload) : await createInquiry(payload);
      if (!res.ok) return setError(res.error);
      toast.success(editing ? 'Inquiry updated' : 'Inquiry added');
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <Dialog size="xl" className="flex max-h-[90svh] flex-col p-0">
        <div className="border-b border-kumo-line p-5">
          <Dialog.Title className="text-lg font-semibold text-kumo-strong">{editing ? 'Edit inquiry' : 'New inquiry'}</Dialog.Title>
          <Dialog.Description className="mt-1 text-kumo-subtle">For requests that came by phone, WhatsApp or in person.</Dialog.Description>
        </div>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Type" value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: String(v) }))} items={INQUIRY_TYPES} className="w-full">
                {INQUIRY_TYPES.map((t) => (
                  <Select.Option key={t.value} value={t.value}>
                    {t.label}
                  </Select.Option>
                ))}
              </Select>
              <Input label="Name" required value={form.name} onChange={set('name')} autoFocus />
              <Input label="Email" type="email" required value={form.email} onChange={set('email')} />
              <Input label="Phone" type="tel" value={form.phone} onChange={set('phone')} />
              <Input label="Group size" type="number" min="1" value={form.groupSize} onChange={set('groupSize')} />
              <Input label="Preferred start date" type="date" value={form.preferredDatesStart} onChange={set('preferredDatesStart')} />
            </div>
            <Input label="Subject" value={form.subject} onChange={set('subject')} />
            <InputArea label="Message" rows={5} value={form.message} onValueChange={(v) => setForm((f) => ({ ...f, message: v }))} />
            {error && <Banner variant="error" description={error} />}
          </div>
          <div className="flex justify-end gap-2 border-t border-kumo-line p-4">
            <Dialog.Close
              disabled={saving}
              render={(props) => (
                <Button {...props} type="button" variant="secondary">
                  Cancel
                </Button>
              )}
            />
            <Button type="submit" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Add inquiry'}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
