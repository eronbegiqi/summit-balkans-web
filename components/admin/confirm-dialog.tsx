'use client';

import { Button, Dialog } from '@cloudflare/kumo';
import { WarningIcon } from '@phosphor-icons/react';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'default';
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  onConfirm,
  loading = false,
}: Props) {
  return (
    <Dialog.Root role="alertdialog" open={open} onOpenChange={(next) => !loading && onOpenChange(next)}>
      <Dialog size="base" className="p-6">
        <div className="flex items-start gap-4">
          {variant === 'danger' && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-kumo-danger-tint">
              <WarningIcon className="h-5 w-5 text-kumo-danger" weight="bold" />
            </div>
          )}
          <div className="flex-1">
            <Dialog.Title className="text-lg font-semibold text-kumo-strong">{title}</Dialog.Title>
            <Dialog.Description className="mt-1.5 text-kumo-subtle">{description}</Dialog.Description>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Dialog.Close
            disabled={loading}
            render={(props) => (
              <Button {...props} variant="secondary">
                {cancelLabel}
              </Button>
            )}
          />
          <Button variant={variant === 'danger' ? 'destructive' : 'primary'} loading={loading} onClick={() => onConfirm()}>
            {confirmLabel}
          </Button>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
