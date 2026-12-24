"use client";

import { motion, useReducedMotion } from "motion/react";
import { Code2, Globe, Palette, ShieldCheck, Smartphone, Upload } from "lucide-react";

const FEATURES = [
  { icon: Upload, title: "Upload once", body: "PDF, DOCX, CSV, web pages and FAQs become searchable in minutes." },
  { icon: ShieldCheck, title: "Only your content", body: "Answers come from your documents with sources, or an honest “I don't know”." },
  { icon: Globe, title: "Every surface", body: "One script tag for websites, a React component, and a WebView for mobile apps." },
  { icon: Code2, title: "Role-aware", body: "Public, student and admin answers via signed tokens from your backend." },
  { icon: Palette, title: "Your brand", body: "Icon, colours, logo and welcome message — changes go live without a deploy." },
  { icon: Smartphone, title: "Mobile first", body: "Built for a 360px phone on 4G, then scaled up." },
];

export function Features() {
  const reduce = useReducedMotion();
  return (
    <section id="how" className="mx-auto max-w-6xl px-4 py-16">
      <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">How it works</h2>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <motion.li
            key={f.title}
            initial={reduce ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.45, delay: (i % 3) * 0.08 }}
            className="rounded-yb border bg-background p-5"
          >
            <f.icon className="size-6 text-brand" aria-hidden />
            <h3 className="mt-3 font-semibold">{f.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
          </motion.li>
        ))}
      </ul>
    </section>
  );
}
