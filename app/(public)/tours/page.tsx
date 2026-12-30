"use client";

import Image from "next/image";
import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Clock, Users, ArrowRight, Mountain } from "lucide-react";
import { formatPrice } from "@/lib/utils";
import { DifficultyDots } from "@/components/ui/DifficultyDots";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { cn } from "@/lib/utils";

type TourType = "ALL" | "GUIDED" | "SELF_GUIDED";
type TourVariant = "ALL" | "QUICK" | "REGULAR" | "CLASSIC";

const FALLBACK_IMAGES: Record<string, string> = {
  "peaks-of-the-balkans-quick":          "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=800&q=80",
  "peaks-of-the-balkans-regular":        "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=800&q=80",
  "peaks-of-the-balkans-classic":        "https://images.unsplash.com/photo-1511884642898-4c92249e20b6?w=800&q=80",
  "peaks-of-the-balkans-quick-self-guided":   "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?w=800&q=80",
  "peaks-of-the-balkans-regular-self-guided": "https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=800&q=80",
  "peaks-of-the-balkans-classic-self-guided": "https://images.unsplash.com/photo-1539635278303-d4002c07eae3?w=800&q=80",
  _guided:    "https://images.unsplash.com/photo-1551632811-561732d1e306?w=800&q=80",
  _selfguided: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80",
  _default:   "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&q=80",
};

function getTourImage(tour: Tour): string {
  if (tour.featuredImageUrl) return tour.featuredImageUrl;
  if (FALLBACK_IMAGES[tour.slug]) return FALLBACK_IMAGES[tour.slug];
  if (tour.tourType === "SELF_GUIDED") return FALLBACK_IMAGES._selfguided;
  return FALLBACK_IMAGES._guided;
}

interface Tour {
  id: number;
  slug: string;
  title: string;
  excerpt: string | null;
  featuredImageUrl: string | null;
  country: string | null;
  durationDays: number;
  difficulty: number;
  pricePerPersonEur: string;
  selfGuidedPriceEur: string | null;
  minParticipants: number | null;
  groupSizeMax: number | null;
  tourType: "GUIDED" | "SELF_GUIDED" | null;
  tourVariant: "QUICK" | "REGULAR" | "CLASSIC" | "OTHER" | null;
  isFlagship: boolean | null;
  bestSeasonStart: string | null;
  bestSeasonEnd: string | null;
  totalDistanceKm: string | null;
  maxElevationM: number | null;
  nextDeparture?: string;
  spotsLeft?: number;
}

const VARIANT_LABELS: Record<string, string> = {
  QUICK: "Quick",
  REGULAR: "Regular",
  CLASSIC: "Classic",
  OTHER: "",
};

const VARIANT_DESCRIPTIONS: Record<string, string> = {
  QUICK: "7 days",
  REGULAR: "11 days",
  CLASSIC: "15 days",
};

// useSearchParams needs a Suspense boundary on a statically rendered page.
export default function ToursPage() {
  return (
    <Suspense>
      <ToursList />
    </Suspense>
  );
}

function ToursList() {
  // The type filter lives in the URL so links such as /tours?type=SELF_GUIDED open filtered.
  const typeParam = useSearchParams().get("type")?.toUpperCase();
  const typeFilter: TourType = typeParam === "GUIDED" || typeParam === "SELF_GUIDED" ? typeParam : "ALL";
  const setTypeFilter = (t: TourType) =>
    window.history.replaceState(null, "", t === "ALL" ? "/tours" : `/tours?type=${t}`);

  const [tours, setTours] = useState<Tour[]>([]);
  const [loading, setLoading] = useState(true);
  const [variantFilter, setVariantFilter] = useState<TourVariant>("ALL");

  useEffect(() => {
    let stale = false; // ignore a slow reply for a filter the visitor already left
    const params = new URLSearchParams();
    if (typeFilter !== "ALL") params.set("type", typeFilter);
    if (variantFilter !== "ALL") params.set("variant", variantFilter);
    fetch(`/api/public/tours?${params}`)
      .then((r) => r.json())
      .then((data: Tour[]) => { if (!stale) { setTours(data); setLoading(false); } })
      .catch(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [typeFilter, variantFilter]);

  const guided = tours.filter((t) => t.tourType === "GUIDED" || !t.tourType);
  const selfGuided = tours.filter((t) => t.tourType === "SELF_GUIDED");
  const showGrouped = typeFilter === "ALL";

  return (
    <>
      {/* Hero */}
      <section className="bg-bone border-b-2 border-divider pt-[72px]">
        <div className="max-w-content mx-auto px-6 md:px-10 py-16">
          <SectionLabel>All Tours</SectionLabel>
          <h1
            className="font-fraunces font-bold tracking-tight leading-[1.05] max-w-[680px]"
            style={{ fontSize: "clamp(36px, 5vw, 64px)" }}
          >
            Guided & self-guided tours across the Balkans.
          </h1>
          <p className="text-xl text-ink/55 mt-4 max-w-[650px]">
            Fixed departure dates, clear prices. Pick your trail and style.
          </p>
        </div>
      </section>

      {/* Filters */}
      <section className="sticky top-16 z-30 bg-bone/95 backdrop-blur-sm border-b-2 border-divider">
        <div className="max-w-content mx-auto px-6 md:px-10 py-3 flex flex-wrap items-center gap-3">
          {/* Type toggle */}
          <div className="flex items-center gap-1 bg-ink/5 rounded-xl p-1">
            {(["ALL", "GUIDED", "SELF_GUIDED"] as TourType[]).map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={cn(
                  "px-4 py-1.5 rounded-lg text-sm font-medium transition-all",
                  typeFilter === t
                    ? "bg-white text-ink shadow-xs font-semibold"
                    : "text-ink/50 hover:text-ink"
                )}
              >
                {t === "ALL" ? "All" : t === "GUIDED" ? "Guided" : "Self-Guided"}
              </button>
            ))}
          </div>

          {/* Variant pills */}
          <div className="flex items-center gap-1.5">
            {(["ALL", "QUICK", "REGULAR", "CLASSIC"] as TourVariant[]).map((v) => (
              <button
                key={v}
                onClick={() => setVariantFilter(v)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-sm border-2 transition-all",
                  variantFilter === v
                    ? "border-brand bg-brand text-white font-semibold"
                    : "border-divider text-ink/55 hover:border-ink/40"
                )}
              >
                {v === "ALL" ? "Any length" : `${VARIANT_LABELS[v]} (${VARIANT_DESCRIPTIONS[v]})`}
              </button>
            ))}
          </div>

          {!loading && (
            <span className="ml-auto font-mono text-xs text-ink/35">
              {tours.length} tour{tours.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>
      </section>

      {/* Tour cards */}
      <section className="py-16 md:py-20">
        <div className="max-w-content mx-auto px-6 md:px-10">
          {loading ? (
            <div className="flex flex-col gap-8">
              {[1, 2, 3].map((i) => (
                <div key={i} className="rounded-card-hero bg-ink/5 animate-pulse" />
              ))}
            </div>
          ) : tours.length === 0 ? (
            <div className="text-center py-24 text-ink/40">
              <Mountain className="w-10 h-10 mx-auto mb-4 opacity-30" />
              <p className="text-lg font-medium">No tours match this filter.</p>
              <button
                onClick={() => { setTypeFilter("ALL"); setVariantFilter("ALL"); }}
                className="mt-4 text-brand underline text-sm"
              >
                Clear filters
              </button>
            </div>
          ) : showGrouped ? (
            <div className="flex flex-col gap-16">
              {guided.length > 0 && (
                <div>
                  <SectionLabel>Guided Tours</SectionLabel>
                  <div className="flex flex-col gap-8 mt-4">
                    {guided.map((tour, i) => <TourCard key={tour.id} tour={tour} priority={i === 0} />)}
                  </div>
                </div>
              )}
              {selfGuided.length > 0 && (
                <div>
                  <SectionLabel>Self-Guided Tours</SectionLabel>
                  <div className="flex flex-col gap-8 mt-4">
                    {selfGuided.map((tour) => <TourCard key={tour.id} tour={tour} />)}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-8">
              {tours.map((tour, i) => <TourCard key={tour.id} tour={tour} priority={i === 0} />)}
            </div>
          )}

          {/* Private trips teaser */}
          <div className="mt-16 border-2 border-divider rounded-card-hero overflow-hidden bg-dark p-8 md:p-12 text-center">
            <div className="text-[11px] text-gold tracking-[0.12em] uppercase mb-4">Don&apos;t see the right trip?</div>
            <h2 className="font-fraunces text-3xl md:text-4xl font-bold text-white tracking-tight mb-4">Design your own.</h2>
            <p className="text-base text-white/55 max-w-md mx-auto mb-8">
              Private trips from 2 people, any duration, any destination in the region. We reply within 24 hours.
            </p>
            <Link href="/private-trips" className="inline-flex items-center gap-2 bg-brand text-white px-7 py-4 rounded-xl font-semibold no-underline hover:opacity-90 transition-opacity">
              Plan a Private Trip <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

function TourCard({ tour, priority = false }: { tour: Tour; priority?: boolean }) {
  const isGuided = tour.tourType !== "SELF_GUIDED";
  const variant = tour.tourVariant && tour.tourVariant !== "OTHER" ? VARIANT_LABELS[tour.tourVariant] : null;
  const price = isGuided ? tour.pricePerPersonEur : (tour.selfGuidedPriceEur ?? tour.pricePerPersonEur);

  return (
    <Link
      href={`/tours/${tour.slug}`}
      className="grid grid-cols-1 md:grid-cols-[420px_1fr] border-2 border-divider rounded-card-hero overflow-hidden bg-white no-underline hover:border-brand hover:-translate-y-0.5 transition-all duration-200 group"
    >
      <div className="relative aspect-16/10 md:aspect-auto md:min-h-[260px]">
        <Image
          src={getTourImage(tour)}
          alt={tour.title}
          fill
          priority={priority}
          sizes="(min-width: 768px) 420px, 100vw"
          className="object-cover"
        />
        {/* Badges */}
        <div className="absolute top-3 left-3 flex gap-1.5">
          <span className={cn(
            "text-[10px] font-semibold px-2 py-1 rounded-sm tracking-[0.06em] uppercase",
            isGuided ? "bg-brand text-white" : "bg-terra text-white"
          )}>
            {isGuided ? "Guided" : "Self-Guided"}
          </span>
          {variant && (
            <span className="text-[10px] font-medium px-2 py-1 rounded-sm tracking-[0.06em] uppercase bg-ink/70 text-white">
              {variant}
            </span>
          )}
          {tour.isFlagship && (
            <span className="text-[10px] font-medium px-2 py-1 rounded-sm tracking-[0.06em] uppercase bg-gold text-ink">
              Popular
            </span>
          )}
        </div>
      </div>

      <div className="p-6 md:py-8 flex flex-col justify-center">
        <DifficultyDots level={tour.difficulty as 1 | 2 | 3 | 4 | 5} className="mb-3" />
        <h2 className="font-fraunces text-2xl md:text-3xl font-bold tracking-tight mb-2">{tour.title}</h2>
        {tour.excerpt && (
          <p className="text-sm md:text-base text-ink/60 leading-relaxed md:leading-6 mb-5 line-clamp-2">{tour.excerpt}</p>
        )}

        <div className="flex flex-wrap gap-2 mb-5" role="list" aria-label="Tour details">
          <span role="listitem" className="inline-flex items-center gap-1.5 rounded-full border border-divider bg-bone px-3 py-1 text-xs font-medium text-ink/60">
            <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            {tour.durationDays} days
          </span>
          {tour.totalDistanceKm && (
            <span role="listitem" className="inline-flex items-center gap-1.5 rounded-full border border-divider bg-bone px-3 py-1 text-xs font-medium text-ink/60">
              <Mountain className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              {Number(tour.totalDistanceKm).toFixed(0)} km
            </span>
          )}
          {tour.minParticipants && (
            <span role="listitem" className="inline-flex items-center gap-1.5 rounded-full border border-divider bg-bone px-3 py-1 text-xs font-medium text-ink/60">
              <Users className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              Min. {tour.minParticipants} pax
            </span>
          )}
          {tour.bestSeasonStart && tour.bestSeasonEnd && (
            <span role="listitem" className="inline-flex items-center rounded-full border border-divider bg-bone px-3 py-1 font-mono text-xs font-medium text-ink/60">
              {tour.bestSeasonStart}–{tour.bestSeasonEnd}
            </span>
          )}
        </div>

        {/* Guided vs self-guided price comparison */}
        {tour.selfGuidedPriceEur && tour.tourType === "GUIDED" && (
          <div className="flex gap-3 mb-4 text-xs text-ink/50">
            <span className="text-ink font-semibold">Guided from {formatPrice(Number(tour.pricePerPersonEur))}</span>
            <span>·</span>
            <span>Self-guided from {formatPrice(Number(tour.selfGuidedPriceEur))}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 mt-auto">
          <div className="font-fraunces text-2xl md:text-3xl font-bold">
            {formatPrice(Number(price))}
            <span className="font-inter text-xs md:text-sm font-normal text-ink/45"> from / person</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-brand font-semibold text-sm group-hover:gap-2.5 transition-all">
            View Tour <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
          </span>
        </div>

        {tour.nextDeparture && (
          <p className="mt-3 font-mono text-[11px] text-ink/40">
            Next departure: <span className="text-brand font-semibold">{tour.nextDeparture}</span>
            {tour.spotsLeft !== undefined && ` · ${tour.spotsLeft} spots left`}
          </p>
        )}
      </div>
    </Link>
  );
}
