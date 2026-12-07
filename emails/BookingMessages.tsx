import { Body, Container, Head, Heading, Html, Link, Preview, Section, Text } from '@react-email/components';
import type { ReactNode } from 'react';

/** Emails the team sends from a booking in the admin. Same look as PaymentReminder. */

const brand = {
  bone: '#F5F2EC',
  ink: '#0E1310',
  terra: '#2e8a57',
  forest: '#3B4A2E',
  gold: '#E8B254',
  divider: '#C9CFC8',
};

function Shell({ preview, heading, children }: { preview: string; heading: string; children: ReactNode }) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: brand.bone, fontFamily: 'Georgia, serif', margin: 0, padding: 0 }}>
        <Section style={{ backgroundColor: brand.terra }}>
          <Container style={{ maxWidth: '600px', margin: '0 auto', padding: '28px 40px' }}>
            <Text style={{ color: '#fff', fontSize: '20px', fontWeight: 700, margin: 0, letterSpacing: '-0.02em' }}>Summit Balkans</Text>
          </Container>
        </Section>
        <Container style={{ maxWidth: '600px', margin: '0 auto', padding: '40px' }}>
          <Heading style={{ color: brand.ink, fontSize: '32px', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.025em', margin: '0 0 16px' }}>
            {heading}
          </Heading>
          {children}
          <Text style={{ color: `${brand.ink}88`, fontSize: '13px', lineHeight: 1.6, margin: '32px 0 0' }}>
            Summit Balkans · info@summitbalkans.com · +383 48 300 155
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const p = { color: `${brand.ink}cc`, fontSize: '16px', lineHeight: 1.6, margin: '0 0 16px' } as const;

function Details({ rows }: { rows: [string, string][] }) {
  return (
    <Section style={{ backgroundColor: '#fff', border: `2px solid ${brand.divider}`, borderRadius: '12px', padding: '8px 20px', margin: '8px 0 24px' }}>
      {rows.map(([label, value]) => (
        <Text key={label} style={{ margin: '10px 0', fontSize: '14px', color: brand.ink }}>
          <span style={{ color: `${brand.ink}88`, fontFamily: 'monospace', fontSize: '11px', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            {label}
          </span>
          <br />
          <strong>{value}</strong>
        </Text>
      ))}
    </Section>
  );
}

function Button({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      style={{ backgroundColor: brand.terra, color: '#fff', padding: '13px 28px', borderRadius: '10px', fontWeight: 700, fontSize: '14px', textDecoration: 'none', display: 'inline-block' }}
    >
      {children}
    </Link>
  );
}

export type PreTripInfoProps = {
  firstName: string;
  bookingRef: string;
  tourName: string;
  dates: string;
  travellers: number;
  balanceEur: number;
  siteUrl: string;
};

export function PreTripInfo({ firstName, bookingRef, tourName, dates, travellers, balanceEur, siteUrl }: PreTripInfoProps) {
  return (
    <Shell preview={`Getting ready for ${tourName} · ${bookingRef}`} heading={`Almost time, ${firstName}.`}>
      <Text style={p}>Your trip is coming up. Here is a quick summary and a few things to check before you travel.</Text>
      <Details
        rows={[
          ['Tour', tourName],
          ['Dates', dates],
          ['Travellers', String(travellers)],
          ['Booking reference', bookingRef],
        ]}
      />
      {balanceEur > 0 && (
        <Text style={{ ...p, color: brand.forest }}>
          <strong>Balance still due: €{balanceEur.toLocaleString('en-GB')}.</strong> Reply to this email or message us on WhatsApp and we&apos;ll arrange it.
        </Text>
      )}
      <Text style={{ ...p, fontWeight: 700, color: brand.ink, margin: '8px 0 8px' }}>Before you go</Text>
      <Text style={p}>
        • Check the packing list and gear you can rent from us.
        <br />• Make sure your travel insurance covers hiking.
        <br />• Tell us about any dietary or medical needs we don&apos;t know yet.
      </Text>
      <Section style={{ margin: '8px 0 16px' }}>
        <Button href={`${siteUrl}/gear`}>See the packing list</Button>
      </Section>
      <Text style={p}>Questions about meeting points, transfers or kit? Just reply to this email.</Text>
    </Shell>
  );
}

export type ReviewRequestProps = {
  firstName: string;
  tourName: string;
  reviewUrl: string;
};

export function ReviewRequest({ firstName, tourName, reviewUrl }: ReviewRequestProps) {
  return (
    <Shell preview={`How was ${tourName}?`} heading={`Thank you, ${firstName}.`}>
      <Text style={p}>
        We hope you enjoyed {tourName}. We&apos;re a small local team, and a few words about your trip help other hikers find us.
      </Text>
      <Section style={{ margin: '8px 0 24px' }}>
        <Button href={reviewUrl}>Leave a review on Google</Button>
      </Section>
      <Text style={p}>If anything could have been better, reply to this email. We read every message.</Text>
    </Shell>
  );
}
