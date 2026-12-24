// k6 load test: 50 concurrent chats against one workspace (docs/ROADMAP.md Phase 6).
//
//   k6 run -e BASE_URL=https://staging.example.com -e KEY=pk_live_xxx -e ORIGIN=https://college.example loadtest/chat.js
//
// Run it against STAGING, never production: every question is a real (billed) Claude + Voyage call.
// The target needs RATE_LIMIT_CHAT_PER_KEY and RATE_LIMIT_CHAT_PER_IP raised (e.g. 2000), or the test only
// measures the rate limiter, and ORIGIN must be one of the key's allowed domains.
// Rough cost: ~800 questions per run (50 users, ~10 s per question incl. reading time) ≈ $0.35 at Haiku 5.5 prices.
import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate, Trend } from "k6/metrics";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const KEY = __ENV.KEY;
const ORIGIN = __ENV.ORIGIN || "http://localhost:5500";
if (!KEY) throw new Error("Pass -e KEY=pk_live_… (a key of the workspace under test)");

const QUESTIONS = (__ENV.QUESTIONS || "")
  .split("|")
  .map((q) => q.trim())
  .filter(Boolean);
const DEFAULT_QUESTIONS = [
  "What are the fees for B.Sc Computer Science?",
  "Is there a hostel for girls?",
  "When does admission close?",
  "What documents do I need for admission?",
  "Do you offer scholarships?",
  "What are the library timings?",
];
const questions = QUESTIONS.length ? QUESTIONS : DEFAULT_QUESTIONS;

const fullAnswer = new Trend("chat_full_answer_ms", true);
const completed = new Rate("chat_completed");
const answered = new Rate("chat_answered");
const rateLimited = new Counter("chat_rate_limited");

export const options = {
  scenarios: {
    chats: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 50 }, // ramp up
        { duration: "2m", target: 50 }, // hold 50 concurrent chats
        { duration: "15s", target: 0 },
      ],
      gracefulRampDown: "30s",
    },
  },
  thresholds: {
    // Release targets: almost every chat completes, and the stream starts quickly.
    chat_completed: ["rate>0.99"],
    http_req_failed: ["rate<0.01"],
    // Time to the first byte of the SSE stream (the `meta` event, before retrieval and the model).
    http_req_waiting: ["p(75)<1000"],
    chat_full_answer_ms: ["p(75)<8000"],
  },
};

export default function () {
  const question = questions[Math.floor(Math.random() * questions.length)];
  const res = http.post(`${BASE_URL}/api/v1/chat`, JSON.stringify({ message: question, surface: "web" }), {
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      "X-YourBot-Key": KEY,
      Origin: ORIGIN,
    },
    timeout: "60s",
    tags: { name: "chat" },
  });
  if (res.status === 429) rateLimited.add(1);

  // k6 reads the whole SSE body; a finished chat ends with a `done` event.
  const body = String(res.body || "");
  const done = res.status === 200 && body.includes("event: done");
  completed.add(done);
  if (done) {
    fullAnswer.add(res.timings.duration);
    answered.add(body.includes('"answered":true'));
  }
  check(res, {
    "status 200": (r) => r.status === 200,
    "stream finished": () => done,
    "no error event": () => !body.includes("event: error"),
  });
  // A person reads the answer before asking again.
  sleep(3 + Math.random() * 4);
}
