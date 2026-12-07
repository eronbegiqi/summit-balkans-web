import { getInquiryRows } from '@/lib/db/queries/inquiries';
import { toDateInputValue } from '@/lib/db/utils';
import { InquiriesList, type InquiryRow } from '@/components/admin/inquiry/inquiries-list';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function InquiriesPage() {
  const raw = await getInquiryRows();
  const rows: InquiryRow[] = raw.map((r) => ({
    id: Number(r.id),
    type: r.type,
    status: r.status ?? 'NEW',
    name: r.name,
    email: r.email,
    phone: r.phone ?? '',
    subject: r.subject ?? '',
    message: r.message ?? '',
    groupSize: r.groupSize ? String(r.groupSize) : '',
    preferredDatesStart: toDateInputValue(r.preferredDatesStart),
    createdAt: toDateInputValue(r.createdAt),
    repliedAt: toDateInputValue(r.repliedAt),
  }));

  return (
    <div className="space-y-6">
      <InquiriesList rows={rows} today={toDateInputValue(new Date())} />
    </div>
  );
}
