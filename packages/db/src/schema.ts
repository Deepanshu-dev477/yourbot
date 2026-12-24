import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

/** Schema mirrors docs/DATABASE.md. Every tenant table has tenant_id + RLS (see migrations). */

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const id = () => uuid("id").primaryKey().defaultRandom();
const tenantRef = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const AUDIENCES = ["public", "student", "admin"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const tenants = pgTable("tenants", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  plan: text("plan", { enum: ["pilot", "starter", "pro"] }).notNull().default("pilot"),
  monthlyQuota: integer("monthly_quota").notNull().default(5000),
  createdAt: createdAt(),
});

export const users = pgTable(
  "users",
  {
    id: id(),
    tenantId: tenantRef(),
    email: text("email").notNull(),
    role: text("role", { enum: ["owner", "editor"] }).notNull().default("editor"),
    createdAt: createdAt(),
  },
  (t) => [unique("users_tenant_email").on(t.tenantId, t.email), index("users_email").on(t.email)],
);

export const apiKeys = pgTable("api_keys", {
  id: id(),
  tenantId: tenantRef(),
  publicKey: text("public_key").notNull().unique(),
  secretKeyHash: text("secret_key_hash").notNull(),
  /** AES-256-GCM copy of the secret key, needed to verify HS256 user tokens. Null for keys made before Phase 5. */
  secretKeyEnc: text("secret_key_enc"),
  allowedOrigins: text("allowed_origins").array().notNull().default(sql`'{}'::text[]`),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const widgetSettings = pgTable("widget_settings", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  branding: jsonb("branding").notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable(
  "documents",
  {
    id: id(),
    tenantId: tenantRef(),
    title: text("title").notNull(),
    sourceType: text("source_type", { enum: ["file", "url", "faq"] }).notNull(),
    sourceUrl: text("source_url"),
    storageKey: text("storage_key"),
    audience: text("audience", { enum: AUDIENCES }).notNull().default("public"),
    status: text("status", { enum: ["queued", "processing", "ready", "failed"] })
      .notNull()
      .default("queued"),
    error: text("error"),
    chunkCount: integer("chunk_count").notNull().default(0),
    contentHash: text("content_hash"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("documents_tenant").on(t.tenantId, t.status)],
);

export const chunks = pgTable(
  "chunks",
  {
    id: id(),
    tenantId: tenantRef(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    audience: text("audience", { enum: AUDIENCES }).notNull(),
    headingPath: text("heading_path"),
    /** Page the chunk came from (crawls); falls back to the document's source. */
    sourceUrl: text("source_url"),
    content: text("content").notNull(),
    tokenCount: integer("token_count").notNull(),
    embedding: vector("embedding", { dimensions: 1024 }).notNull(),
    tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('simple', content)`),
    createdAt: createdAt(),
  },
  (t) => [
    index("chunks_embedding_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops")),
    index("chunks_tenant_audience").on(t.tenantId, t.audience),
    index("chunks_tsv").using("gin", t.tsv),
  ],
);

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    tenantId: tenantRef(),
    endUserId: text("end_user_id"),
    role: text("role", { enum: AUDIENCES }).notNull().default("public"),
    surface: text("surface", { enum: ["web", "react", "mobile", "admin"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("conversations_tenant_time").on(t.tenantId, t.createdAt.desc())],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    tenantId: tenantRef(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    sender: text("sender", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    sources: jsonb("sources").notNull().default(sql`'[]'::jsonb`),
    answered: boolean("answered"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    latencyMs: integer("latency_ms"),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_conv").on(t.conversationId, t.createdAt),
    index("messages_tenant_time").on(t.tenantId, t.createdAt.desc()),
  ],
);

export const feedback = pgTable("feedback", {
  messageId: uuid("message_id")
    .primaryKey()
    .references(() => messages.id, { onDelete: "cascade" }),
  tenantId: tenantRef(),
  rating: smallint("rating").notNull(),
  comment: text("comment"),
  createdAt: createdAt(),
});

export const usageDaily = pgTable(
  "usage_daily",
  {
    tenantId: tenantRef(),
    day: date("day").notNull(),
    questions: integer("questions").notNull().default(0),
    tokensIn: bigint("tokens_in", { mode: "number" }).notNull().default(0),
    tokensOut: bigint("tokens_out", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.day] })],
);

/** Tables protected by the tenant_isolation RLS policy. */
export const TENANT_TABLES = [
  "users",
  "api_keys",
  "widget_settings",
  "documents",
  "chunks",
  "conversations",
  "messages",
  "feedback",
  "usage_daily",
] as const;
