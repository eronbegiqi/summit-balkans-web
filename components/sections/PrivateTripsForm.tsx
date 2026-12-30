"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check } from "lucide-react";
import Link from "next/link";
import { privateTripSchema, type PrivateTripFormData } from "@/lib/schemas";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { NewsletterOptIn } from "@/components/ui/NewsletterOptIn";

const labelClass = "text-[13px] font-semibold block mb-1.5";
const inputClass =
  "w-full px-3.5 py-[11px] border-2 border-divider rounded-lg font-inter text-[15px] bg-white outline-hidden focus:border-forest transition-colors";

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="text-xs text-red-600 mt-1">{message}</p> : null;
}

export function PrivateTripsForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [serverError, setServerError] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [newsletter, setNewsletter] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PrivateTripFormData>({
    resolver: zodResolver(privateTripSchema),
    defaultValues: { groupSize: 2 },
  });

  const onSubmit = async (data: PrivateTripFormData) => {
    setServerError(false);
    try {
      const res = await fetch("/api/private-trip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, newsletter }),
      });
      if (!res.ok) throw new Error();
      setSentTo(data.name.split(" ")[0]);
    } catch {
      setServerError(true);
    }
  };

  // Error text and red state for one field, wired up for screen readers.
  const aria = (key: keyof PrivateTripFormData) => ({
    "aria-invalid": !!errors[key],
    "aria-describedby": errors[key] ? `trip-${key}-error` : undefined,
  });

  return (
    <section id="enquiry" className="py-16 md:py-24 scroll-mt-16">
      <div className="max-w-content mx-auto px-6 lg:px-10">
        {sentTo ? (
          <div className="text-center py-12" role="status">
            <div className="w-14 h-14 rounded-full bg-forest flex items-center justify-center mx-auto mb-5">
              <Check className="w-7 h-7 text-white" strokeWidth={2} />
            </div>
            <h2 className="font-fraunces text-3xl font-bold tracking-tight mb-3">Thanks, {sentTo}. We got your request.</h2>
            <p className="text-ink/65">We&apos;ll send you a custom itinerary proposal within 24 hours.</p>
          </div>
        ) : (
          <div className="grid gap-12 lg:gap-20 items-start grid-cols-1 lg:grid-cols-[1fr_420px]">
          <div>
            <SectionLabel>Private trip</SectionLabel>
            <h2
              className="font-fraunces font-bold tracking-tight mb-8"
              style={{ fontSize: "clamp(30px, 3.5vw, 44px)" }}
            >
              Tell us about your trip
            </h2>

            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="trip-name" className={labelClass}>Your name *</label>
                  <input {...register("name")} {...aria("name")} id="trip-name" type="text" autoComplete="name" className={inputClass} />
                  <FieldError id="trip-name-error" message={errors.name?.message} />
                </div>
                <div>
                  <label htmlFor="trip-email" className={labelClass}>Email address *</label>
                  <input {...register("email")} {...aria("email")} id="trip-email" type="email" autoComplete="email" className={inputClass} />
                  <FieldError id="trip-email-error" message={errors.email?.message} />
                </div>
                <div>
                  <label htmlFor="trip-dateFrom" className={labelClass}>From date *</label>
                  <input {...register("dateFrom")} {...aria("dateFrom")} id="trip-dateFrom" type="date" className={inputClass} />
                  <FieldError id="trip-dateFrom-error" message={errors.dateFrom?.message} />
                </div>
                <div>
                  <label htmlFor="trip-dateTo" className={labelClass}>To date *</label>
                  <input {...register("dateTo")} {...aria("dateTo")} id="trip-dateTo" type="date" className={inputClass} />
                  <FieldError id="trip-dateTo-error" message={errors.dateTo?.message} />
                </div>
                <div>
                  <label htmlFor="trip-groupSize" className={labelClass}>Number of people * (2–12)</label>
                  <input
                    {...register("groupSize", { valueAsNumber: true })}
                    {...aria("groupSize")}
                    id="trip-groupSize"
                    type="number"
                    inputMode="numeric"
                    min={2}
                    max={12}
                    className={inputClass}
                  />
                  <FieldError id="trip-groupSize-error" message={errors.groupSize?.message} />
                </div>
                <div>
                  <label htmlFor="trip-phone" className={labelClass}>Phone (optional)</label>
                  <input {...register("phone")} id="trip-phone" type="tel" autoComplete="tel" className={inputClass} />
                </div>
              </div>

              <div>
                <label htmlFor="trip-message" className={labelClass}>Message (optional)</label>
                <textarea
                  {...register("message")}
                  id="trip-message"
                  rows={5}
                  className={`${inputClass} resize-y`}
                  placeholder="Where would you like to go, and what kind of trip do you have in mind?"
                />
              </div>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  required
                  checked={agreePrivacy}
                  onChange={(e) => setAgreePrivacy(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-brand shrink-0"
                />
                <span className="text-sm text-ink">
                  I agree to the{" "}
                  <Link href="/legal/privacy-policy" target="_blank" className="text-brand underline underline-offset-2">
                    Privacy Policy
                  </Link>
                  {" "}and consent to Summit Balkans contacting me about my inquiry.
                </span>
              </label>

              <NewsletterOptIn checked={newsletter} onChange={setNewsletter} />

              {serverError && (
                <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                  Something went wrong. Please try again or message us on WhatsApp.
                </p>
              )}
              <button
                type="submit"
                disabled={isSubmitting || !agreePrivacy}
                className="bg-brand text-white px-8 py-4 rounded-xl font-semibold text-[15px] border-none cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting ? "Sending…" : "Send Request"}
              </button>
            </form>
          </div>

          {/* Sidebar */}
          <div className="relative lg:sticky lg:top-24 bg-dark rounded-2xl p-8 text-white">
            <div className="text-[11px] text-white/35 tracking-widest uppercase mb-4">
              What&apos;s included
            </div>
            <ul className="list-none flex flex-col gap-2.5 text-sm text-white/65 mb-8">
              {[
                "Custom itinerary designed around you",
                "Expert local guide",
                "All accommodation arranged",
                "Meals as agreed",
                "Permits & logistics",
                "24-hour guide support",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-gold shrink-0" strokeWidth={2} />
                  {item}
                </li>
              ))}
            </ul>

            <div className="border-t border-white/10 pt-6">
              <div className="text-[11px] text-white/35 tracking-widest uppercase mb-3">
                Indicative pricing
              </div>
              <div className="flex flex-col gap-2 text-sm text-white/50">
                <div className="flex justify-between">
                  <span>Day hike (2 pax)</span>
                  <span className="font-mono text-white/70">from €120/person</span>
                </div>
                <div className="flex justify-between">
                  <span>3-day trek</span>
                  <span className="font-mono text-white/70">from €350/person</span>
                </div>
                <div className="flex justify-between">
                  <span>10-day expedition</span>
                  <span className="font-mono text-white/70">from €990/person</span>
                </div>
              </div>
            </div>
          </div>
          </div>
        )}
      </div>
    </section>
  );
}
