'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Banner, Button, Checkbox, Dialog, Input, InputArea, Select } from '@cloudflare/kumo';
import { createCustomer, updateCustomer, type CustomerInput } from '@/lib/actions/customers';

export type CustomerFormValues = {
  id?: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  fitnessLevel: string;
  marketingConsent: boolean;
  emergencyContactName: string;
  emergencyContactPhone: string;
  dietaryRequirements: string;
  medicalNotes: string;
  notes: string;
};

export const EMPTY_CUSTOMER: CustomerFormValues = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  country: '',
  fitnessLevel: '',
  marketingConsent: false,
  emergencyContactName: '',
  emergencyContactPhone: '',
  dietaryRequirements: '',
  medicalNotes: '',
  notes: '',
};

const FITNESS = [
  { value: '', label: 'Not known' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
  { value: 'EXPERT', label: 'Expert' },
];

/** Add or edit a customer. Pass `initial` with an id to edit. */
export function CustomerDialog({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: CustomerFormValues | null;
}) {
  const router = useRouter();
  const [form, setForm] = useState<CustomerFormValues>(initial ?? EMPTY_CUSTOMER);
  const [error, setError] = useState('');
  const [saving, start] = useTransition();
  const editing = Boolean(initial?.id);

  useEffect(() => {
    if (open) {
      setForm(initial ?? EMPTY_CUSTOMER);
      setError('');
    }
  }, [open, initial]);

  const set = (key: keyof CustomerFormValues) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setText = (key: keyof CustomerFormValues) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const payload: CustomerInput = { ...form, fitnessLevel: (form.fitnessLevel || null) as CustomerInput['fitnessLevel'] };
    start(async () => {
      const res = initial?.id ? await updateCustomer(initial.id, payload) : await createCustomer(payload);
      if (!res.ok) return setError(res.error);
      toast.success(editing ? 'Customer updated' : 'Customer added');
      onOpenChange(false);
      if (!editing && res.data && 'id' in res.data) router.push(`/admin/customers/${res.data.id}`);
      else router.refresh();
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <Dialog size="xl" className="flex max-h-[90svh] flex-col p-0">
        <div className="border-b border-kumo-line p-5">
          <Dialog.Title className="text-lg font-semibold text-kumo-strong">{editing ? 'Edit customer' : 'New customer'}</Dialog.Title>
          <Dialog.Description className="mt-1 text-kumo-subtle">Contact details, trip needs and private notes.</Dialog.Description>
        </div>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="First name" required value={form.firstName} onChange={set('firstName')} autoFocus />
              <Input label="Last name" required value={form.lastName} onChange={set('lastName')} />
              <Input label="Email" type="email" required value={form.email} onChange={set('email')} />
              <Input label="Phone" type="tel" value={form.phone} onChange={set('phone')} />
              <Input label="Country" value={form.country} onChange={set('country')} />
              <Select label="Fitness level" value={form.fitnessLevel} onValueChange={(v) => setForm((f) => ({ ...f, fitnessLevel: String(v ?? '') }))} items={FITNESS} className="w-full">
                {FITNESS.map((o) => (
                  <Select.Option key={o.value || 'none'} value={o.value}>
                    {o.label}
                  </Select.Option>
                ))}
              </Select>
              <Input label="Emergency contact" value={form.emergencyContactName} onChange={set('emergencyContactName')} />
              <Input label="Emergency phone" type="tel" value={form.emergencyContactPhone} onChange={set('emergencyContactPhone')} />
            </div>
            <InputArea label="Dietary requirements" rows={2} value={form.dietaryRequirements} onValueChange={setText('dietaryRequirements')} />
            <InputArea label="Medical notes" rows={2} value={form.medicalNotes} onValueChange={setText('medicalNotes')} />
            <InputArea label="Internal notes" description="Only the team sees these." rows={3} value={form.notes} onValueChange={setText('notes')} />
            <Checkbox
              label="Agreed to receive the newsletter"
              checked={form.marketingConsent}
              onCheckedChange={(c) => setForm((f) => ({ ...f, marketingConsent: Boolean(c) }))}
            />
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
              {editing ? 'Save changes' : 'Add customer'}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
