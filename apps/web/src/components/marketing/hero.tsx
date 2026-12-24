"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import Link from "next/link";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { ChatPreview } from "./chat-preview";

gsap.registerPlugin(useGSAP);

const HEADLINE = ["Answers", "from", "your", "own", "content."];

export function Hero() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap
          .timeline({ defaults: { ease: "power3.out" } })
          .from("[data-word]", { yPercent: 110, opacity: 0, duration: 0.7, stagger: 0.07 })
          .from("[data-fade]", { y: 16, opacity: 0, duration: 0.5, stagger: 0.1 }, "-=0.3");
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} className="mx-auto grid max-w-6xl gap-10 px-4 pt-12 pb-16 md:grid-cols-2 md:items-center md:pt-20">
      <div>
        <p data-fade className="mb-4 text-sm font-medium text-brand">
          For colleges, ed-tech and SaaS teams
        </p>
        <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">
          {HEADLINE.map((w) => (
            <span key={w} className="mr-[0.25em] inline-block overflow-hidden align-bottom">
              <span data-word className="inline-block">
                {w}
              </span>
            </span>
          ))}
        </h1>
        <p data-fade className="mt-4 max-w-prose text-lg text-muted-foreground">
          Upload your syllabus, help pages and admin guides. YourBot answers students, parents and staff on your
          website, app and admin panel — with sources, in your brand.
        </p>
        <div data-fade className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/login">Start free pilot</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href="#how">See how it works</a>
          </Button>
        </div>
      </div>
      <div data-fade>
        <ChatPreview />
      </div>
    </section>
  );
}
