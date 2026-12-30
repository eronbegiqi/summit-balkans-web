import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const cards = [
  {
    title: "Group Tours",
    desc: "Join a scheduled departure with up to 12 travellers and a local guide.",
    href: "/tours?type=GUIDED",
    cta: "See group tours",
    image: "/images/about-us-img.webp",
  },
  {
    title: "Private Trips",
    desc: "Your group, your route, your pace. An itinerary designed around you.",
    href: "/private-trips",
    cta: "Plan your trip",
    image: "/images/Albania.webp",
  },
  {
    title: "Self-Guided",
    desc: "GPX tracks, booked guesthouses and an emergency contact. You hike on your own.",
    href: "/tours?type=SELF_GUIDED",
    cta: "See self-guided tours",
    image: "/images/kosova-thumbs-img.webp",
  },
];

export function HowYouTravel() {
  return (
    <section className="bg-bone py-16 md:py-24 border-t-2 border-b-2 border-divider">
      <div className="max-w-content mx-auto px-4 md:px-10">
        <h2
          className="font-fraunces font-bold tracking-tight leading-[1.1] mb-10 md:mb-12"
          style={{ fontSize: "clamp(28px, 4vw, 48px)" }}
        >
          Find your style
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5">
          {cards.map((card) => (
            <Link
              key={card.title}
              href={card.href}
              className="group flex flex-col overflow-hidden rounded-card border-2 border-divider bg-white no-underline hover:border-brand transition-colors duration-200"
            >
              <div className="relative aspect-3/2 overflow-hidden">
                <Image
                  src={card.image}
                  alt=""
                  fill
                  sizes="(min-width: 768px) 33vw, 100vw"
                  className="object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.03]"
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <h3 className="font-fraunces text-2xl font-bold mb-2 tracking-tight text-ink">{card.title}</h3>
                <p className="text-[15px] text-ink/65 leading-[1.6] mb-6">{card.desc}</p>
                <span className="mt-auto inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                  {card.cta}
                  <ArrowRight
                    className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                    strokeWidth={2}
                  />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
