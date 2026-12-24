"use client";

import { motion, useReducedMotion } from "motion/react";
import { GraduationCap } from "lucide-react";

const MESSAGES = [
  { from: "user", text: "What subjects are in B.Sc CS semester 3?" },
  { from: "bot", text: "Semester 3 covers Data Structures, DBMS, Operating Systems and Discrete Maths." },
] as const;

/** Static, decorative preview of the chat window. Uses the same --yb-* tokens as the real widget. */
export function ChatPreview() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden className="mx-auto w-full max-w-sm overflow-hidden rounded-yb border bg-background shadow-xl">
      <div className="flex h-14 items-center gap-3 bg-header px-4 text-header-fg">
        <span className="grid size-8 place-items-center rounded-full bg-header-fg/15">
          <GraduationCap className="size-4" />
        </span>
        <div className="leading-tight">
          <p className="text-sm font-semibold">Admissions Assistant</p>
          <p className="text-xs opacity-80">Usually replies instantly</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 bg-surface p-4">
        {MESSAGES.map((m, i) => (
          <motion.div
            key={m.text}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9 + i * 0.8, duration: 0.4 }}
            className={
              m.from === "user"
                ? "ml-auto max-w-[85%] rounded-yb bg-brand px-3 py-2 text-sm text-brand-fg"
                : "max-w-[85%] rounded-yb border bg-background px-3 py-2 text-sm"
            }
          >
            {m.text}
          </motion.div>
        ))}
        <motion.div
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 2.6 }}
          className="flex gap-2"
        >
          <span className="rounded-full border bg-background px-2 py-0.5 text-xs text-muted-foreground">
            BSc CS Syllabus 2026
          </span>
        </motion.div>
      </div>
    </div>
  );
}
