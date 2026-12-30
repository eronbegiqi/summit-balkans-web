export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { render } from "@react-email/render";
import { db } from "@/lib/db/client";
import { inquiries } from "@/lib/db/schema";
import { privateTripSchema } from "@/lib/schemas";
import { recordNewsletterOptIn } from "@/lib/newsletter";
import { PrivateTripAutoReply } from "@/emails/PrivateTripAutoReply";
import { AdminPrivateTripAlert } from "@/emails/AdminPrivateTripAlert";

const getResend = () => new Resend(process.env.RESEND_API_KEY ?? '');
const FROM = process.env.RESEND_FROM ?? "Summit Balkans <info@summitbalkans.com>";
const ADMIN = process.env.ADMIN_EMAIL ?? "info@summitbalkans.com";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = privateTripSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: "Invalid data", issues: result.error.issues }, { status: 400 });
    }

    const data = result.data;

    const dates = `${data.dateFrom} → ${data.dateTo}`;
    const message = [
      `Dates: ${dates}`,
      `Group: ${data.groupSize} people`,
      data.message ? `Message: ${data.message}` : "",
    ].filter(Boolean).join("\n");

    await Promise.all([
      // Save to DB
      db.insert(inquiries).values({
        type: "PRIVATE_TRIP",
        name: data.name,
        email: data.email,
        phone: data.phone || undefined,
        subject: `Private trip: ${data.groupSize} people · ${dates}`,
        message,
        groupSize: data.groupSize,
        preferredDatesStart: new Date(data.dateFrom),
        preferredDatesEnd: new Date(data.dateTo),
        sourcePage: req.headers.get("referer") ?? undefined,
        status: "NEW",
      }),
      // Emails
      getResend().emails.send({
        from: FROM,
        to: data.email,
        subject: "We'll design your Balkans route — Summit Balkans",
        html: await render(PrivateTripAutoReply({ name: data.name, groupSize: data.groupSize, dates })),
      }),
      getResend().emails.send({
        from: FROM,
        to: ADMIN,
        replyTo: data.email,
        subject: `Private trip enquiry — ${data.name} · ${data.groupSize} people · ${dates}`,
        html: await render(AdminPrivateTripAlert({
          name: data.name,
          email: data.email,
          phone: data.phone,
          message: data.message,
          groupSize: data.groupSize,
          dates,
        })),
      }),
    ]);

    if (data.newsletter) {
      await recordNewsletterOptIn({ email: data.email, name: data.name, source: "private trip form" }).catch((e) => console.error("[api/private-trip] newsletter", e));
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/private-trip]", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
