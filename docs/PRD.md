# Product Requirements Document (PRD)

**Product:** YourBot — embeddable AI chatbot for organisations
**Version:** MVP 1.0
**Status:** Draft

## 1. Problem

Students, parents, customers and staff ask the same questions again and again: course details, fees, admission dates, how to use the app, how to do admin tasks. Answers exist on websites, PDFs and help pages but are hard to find. Support teams spend hours repeating them.

## 2. Solution

A chatbot that any organisation embeds with one line of code. It answers instantly from that organisation's own content, shows where each answer came from, and gives different users (public, students, admins) the answers meant for them.

## 3. Target customers

- **Primary:** colleges, schools, coaching institutes, ed-tech platforms (course curriculum, admissions, fees, LMS help)
- **Secondary:** SaaS products and businesses with websites and apps needing a help bot

## 4. Personas

| Persona | Goal | Where they use it |
| --- | --- | --- |
| Client admin (buyer) | Set up the bot, upload content, brand it, see analytics | Dashboard |
| Website visitor / parent | Quick answers on courses, fees, admissions | Public website |
| Student / app user | Help with syllabus, timetable, app features | Web app, mobile app |
| Institution staff / admin | How to do admin tasks in their panel | Admin panel |
| Client developer | Install the widget fast | Install page, docs |

## 5. MVP scope

### In scope

1. **Accounts** — tenant signup, dashboard login, team members (owner, editor)
2. **Keys** — public key, secret key, allowed domains
3. **Knowledge base** — upload PDF/DOCX/CSV/TXT, crawl URL, manual FAQs, audience tag per document, status, re-sync, delete
4. **Chat** — streamed answers, citations, follow-up questions, "I don't know" fallback, suggested questions
5. **Widget** — one script tag, iframe-isolated chat, mobile-first
6. **Branding** — launcher icon, colours, header logo, bot name, subtitle, welcome message, light/dark
7. **Roles** — public / student / admin content via signed tokens
8. **Integrations** — HTML, WordPress, React/Next.js package, mobile WebView
9. **Insights** — conversation logs, thumbs up/down, unanswered questions, usage counts
10. **Playground** — test the bot in the dashboard before going live

### Out of scope (MVP)

Desktop app, native mobile SDK, billing, multilingual UI, live-agent handoff, actions (bookings, payments), model fine-tuning.

## 6. User stories

| ID | As a… | I want to… | So that… |
| --- | --- | --- | --- |
| US-01 | client admin | sign up and get an install snippet | I can go live the same day |
| US-02 | client admin | upload my syllabus PDF | the bot can answer course questions |
| US-03 | client admin | mark documents as admin-only | students never see internal procedures |
| US-04 | client admin | set my logo, colours and chat icon | the bot looks like part of my site |
| US-05 | client admin | see questions the bot couldn't answer | I know what content to add |
| US-06 | visitor | ask a question in plain language on my phone | I get an answer without searching |
| US-07 | visitor | see the source of an answer | I can trust it |
| US-08 | student | ask about my timetable inside the app | I don't have to leave the app |
| US-09 | staff admin | ask how to publish results inside the admin panel | I finish the task faster |
| US-10 | client developer | add the bot to our React app with a component | integration takes minutes |

## 7. Functional requirements

- FR-1 The bot must answer only from the tenant's indexed content.
- FR-2 When no relevant content is found, the bot must say so and suggest contacting the organisation.
- FR-3 Every answer must include up to 3 source references.
- FR-4 Retrieval must be restricted to the tenant and to audiences allowed for the user's role.
- FR-5 Public keys must only work from allowed domains.
- FR-6 Branding changes must reach live widgets within 2 minutes without redeploying.
- FR-7 Uploaded documents must show processing status and failure reasons.
- FR-8 Conversations must be stored and viewable by the tenant.

## 8. Non-functional requirements

| Area | Target |
| --- | --- |
| Latency | First streamed token < 1.5 s (p75) |
| Widget size | Loader < 15 KB gzipped; chat iframe loads only on first open |
| Availability | 99.5% monthly during MVP |
| Ingestion | 50-page PDF searchable in < 2 min |
| Mobile | Works on iOS Safari 16+, Android Chrome 110+, low-end Android over 4G |
| Accessibility | WCAG 2.1 AA for widget and dashboard |
| Security | Strict tenant isolation, OWASP Top 10 reviewed |

## 9. Success metrics (pilot)

- 2–3 pilot clients live on web and mobile by week 10
- ≥ 85% correct answers on each client's evaluation set
- ≥ 80% positive feedback on rated answers
- ≥ 40% of support questions on pilot sites handled by the bot

## 10. Open questions

- Pricing model: per question, per seat, or flat tiers?
- Data residency requirement for Indian institutions (India-only storage)?
- Which LMS/ERP systems do pilot clients use (future connectors)?
