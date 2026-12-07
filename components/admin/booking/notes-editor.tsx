'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button, InputArea } from '@cloudflare/kumo';
import { saveInternalNotes } from '@/lib/actions/bookings';

export function NotesEditor({ bookingId, initialNotes }: { bookingId: number; initialNotes: string | null }) {
  const [saved, setSaved] = useState(initialNotes ?? '');
  const [notes, setNotes] = useState(saved);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      try {
        await saveInternalNotes(bookingId, notes);
        setSaved(notes);
        toast.success('Notes saved');
      } catch {
        toast.error('Could not save the notes');
      }
    });
  }

  return (
    <div className="space-y-2">
      <InputArea aria-label="Internal notes" value={notes} onValueChange={setNotes} rows={5} placeholder="Only the team sees these notes…" />
      {notes !== saved && (
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setNotes(saved)} disabled={pending}>
            Discard
          </Button>
          <Button size="sm" variant="primary" onClick={save} loading={pending}>
            Save notes
          </Button>
        </div>
      )}
    </div>
  );
}
