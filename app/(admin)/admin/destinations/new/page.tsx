import { DestinationForm } from '@/components/admin/destinations/destination-form';

export default function NewDestinationPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-kumo-strong">New destination</h1>
        <p className="mt-1 text-kumo-subtle">A country, town or trail stop shown on the public site.</p>
      </div>
      <DestinationForm />
    </div>
  );
}
