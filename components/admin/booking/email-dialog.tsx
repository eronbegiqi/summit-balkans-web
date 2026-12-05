'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Banner, Button, Dialog, Loader, Select } from '@cloudflare/kumo';
import { PaperPlaneTiltIcon } from '@phosphor-icons/react';
import { previewBookingEmail, sendBookingEmail } from '@/lib/actions/bookings';

export const EMAIL_TEMPLATES = [
  { value: 'confirmation', label: 'Booking confirmation' },
  { value: 'payment_reminder', label: 'Balance reminder' },
  { value: 'pre_trip', label: 'Pre-trip information' },
  { value: 'review_request', label: 'Review request' },
] as const;

export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number]['value'];

type Preview = { ok: true; to: string; subject: string; html: string } | { ok: false; reason: string };

/** Pick a template, see exactly what the customer will get, then send it. */
export function EmailDialog({
  bookingId,
  open,
  onOpenChange,
  initialTemplate = 'confirmation',
}: {
  bookingId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTemplate?: EmailTemplate;
}) {
  const router = useRouter();
  const [template, setTemplate] = useState<EmailTemplate>(initialTemplate);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, startSend] = useTransition();

  useEffect(() => {
    if (open) setTemplate(initialTemplate);
  }, [open, initialTemplate]);

  useEffect(() => {
    if (!open || !bookingId) return;
    let live = true;
    setLoading(true);
    previewBookingEmail(bookingId, template)
      .then((p) => live && setPreview(p))
      .catch(() => live && setPreview({ ok: false, reason: 'Could not load the preview. Check your connection.' }))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [open, bookingId, template]);

  function send() {
    if (!bookingId) return;
    startSend(async () => {
      const res = await sendBookingEmail(bookingId, template);
      if (res.ok) {
        toast.success(`Email sent to ${res.data.to}`);
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <Dialog size="xl" className="flex max-h-[90svh] flex-col p-0">
        <div className="border-b border-kumo-line p-5">
          <Dialog.Title className="text-lg font-semibold text-kumo-strong">Email the customer</Dialog.Title>
          <Dialog.Description className="mt-1 text-kumo-subtle">
            Built from the booking as it is now. Replies go to the team inbox.
          </Dialog.Description>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Select
              label="Template"
              value={template}
              onValueChange={(v) => setTemplate(v as EmailTemplate)}
              items={EMAIL_TEMPLATES.map((t) => ({ value: t.value, label: t.label }))}
              className="w-60"
            >
              {EMAIL_TEMPLATES.map((t) => (
                <Select.Option key={t.value} value={t.value}>
                  {t.label}
                </Select.Option>
              ))}
            </Select>
            {preview?.ok && (
              <dl className="min-w-0 flex-1 text-sm">
                <div className="truncate">
                  <dt className="inline text-kumo-subtle">To: </dt>
                  <dd className="inline font-medium text-kumo-default">{preview.to}</dd>
                </div>
                <div className="truncate">
                  <dt className="inline text-kumo-subtle">Subject: </dt>
                  <dd className="inline font-medium text-kumo-default">{preview.subject}</dd>
                </div>
              </dl>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden bg-kumo-recessed">
          {loading || !preview ? (
            <div className="flex h-[52svh] items-center justify-center">
              <Loader />
            </div>
          ) : preview.ok ? (
            <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="h-[52svh] w-full border-0 bg-white" />
          ) : (
            <div className="p-5">
              <Banner variant="alert" title="This email can't be sent yet" description={preview.reason} />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-kumo-line p-4">
          <Dialog.Close
            disabled={sending}
            render={(props) => (
              <Button {...props} variant="secondary">
                Close
              </Button>
            )}
          />
          <Button variant="primary" icon={<PaperPlaneTiltIcon />} loading={sending} disabled={!preview?.ok || loading} onClick={send}>
            Send email
          </Button>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
