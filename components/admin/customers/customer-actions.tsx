'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, DropdownMenu, LinkButton } from '@cloudflare/kumo';
import { DotsThreeIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { deleteCustomer } from '@/lib/actions/customers';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import { CustomerDialog, type CustomerFormValues } from './customer-dialog';

export function CustomerActions({ customer, bookingCount }: { customer: CustomerFormValues & { id: number }; bookingCount: number }) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, start] = useTransition();

  function remove() {
    start(async () => {
      const res = await deleteCustomer(customer.id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success('Customer deleted');
      router.push('/admin/customers');
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <LinkButton href={`/admin/bookings/new?customer=${customer.id}`} variant="primary" icon={<PlusIcon weight="bold" />}>
        New booking
      </LinkButton>
      <Button variant="secondary" icon={<PencilSimpleIcon />} onClick={() => setEditOpen(true)}>
        Edit
      </Button>
      <DropdownMenu>
        <DropdownMenu.Trigger render={<Button variant="secondary" shape="square" icon={<DotsThreeIcon weight="bold" />} aria-label="More actions" />} />
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item icon={TrashIcon} variant="danger" disabled={bookingCount > 0} onClick={() => setDeleteOpen(true)}>
            {bookingCount > 0 ? 'Has bookings — can’t delete' : 'Delete…'}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
      <CustomerDialog open={editOpen} onOpenChange={setEditOpen} initial={customer} />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${customer.firstName} ${customer.lastName}?`}
        description="Their contact details and notes will be removed. This can't be undone."
        confirmLabel="Delete customer"
        variant="danger"
        loading={deleting}
        onConfirm={remove}
      />
    </div>
  );
}
