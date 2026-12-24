# Database Design

Postgres 16 + `pgvector` on Neon. ORM: Drizzle. All tenant-owned tables carry `tenant_id`.

## 1. Entity overview

```
tenants 1─* users
tenants 1─* api_keys
tenants 1─1 widget_settings
tenants 1─* documents 1─* chunks
tenants 1─* conversations 1─* messages 1─0..1 feedback
tenants 1─* usage_daily
```

## 2. Tables

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE tenants (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  slug          text UNIQUE NOT NULL,
  plan          text NOT NULL DEFAULT 'pilot',          -- pilot | starter | pro
  monthly_quota int  NOT NULL DEFAULT 5000,              -- questions / month
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (                                    -- dashboard members
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email      text NOT NULL,
  role       text NOT NULL DEFAULT 'editor',             -- owner | editor
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email)
);

CREATE TABLE api_keys (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  public_key       text UNIQUE NOT NULL,                 -- pk_live_xxx
  secret_key_hash  text NOT NULL,                        -- argon2/sha256 of sk_live_xxx
  allowed_origins  text[] NOT NULL DEFAULT '{}',
  revoked_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE widget_settings (
  tenant_id   uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  branding    jsonb NOT NULL,                            -- validated by BrandingSchema
  version     int   NOT NULL DEFAULT 1,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title        text NOT NULL,
  source_type  text NOT NULL,                            -- file | url | faq
  source_url   text,
  storage_key  text,
  audience     text NOT NULL DEFAULT 'public',           -- public | student | admin
  status       text NOT NULL DEFAULT 'queued',           -- queued | processing | ready | failed
  error        text,
  chunk_count  int  NOT NULL DEFAULT 0,
  content_hash text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chunks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  document_id  uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  audience     text NOT NULL,
  heading_path text,                                     -- "Courses > B.Sc CS > Sem 3"
  content      text NOT NULL,
  token_count  int  NOT NULL,
  embedding    vector(1024) NOT NULL,
  tsv          tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE conversations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  end_user_id  text,                                     -- from signed token, else anonymous id
  role         text NOT NULL DEFAULT 'public',
  surface      text NOT NULL,                            -- web | react | mobile | admin
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender          text NOT NULL,                         -- user | assistant
  content         text NOT NULL,
  sources         jsonb NOT NULL DEFAULT '[]',
  answered        boolean,                               -- false = no relevant context found
  input_tokens    int,
  output_tokens   int,
  latency_ms      int,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE feedback (
  message_id  uuid PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  tenant_id   uuid NOT NULL,
  rating      smallint NOT NULL,                         -- 1 = up, -1 = down
  comment     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usage_daily (
  tenant_id  uuid NOT NULL,
  day        date NOT NULL,
  questions  int  NOT NULL DEFAULT 0,
  tokens_in  bigint NOT NULL DEFAULT 0,
  tokens_out bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (tenant_id, day)
);
```

## 3. Indexes

```sql
CREATE INDEX chunks_embedding_hnsw ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX chunks_tenant_audience ON chunks (tenant_id, audience);
CREATE INDEX chunks_tsv ON chunks USING gin (tsv);
CREATE INDEX documents_tenant ON documents (tenant_id, status);
CREATE INDEX messages_conv ON messages (conversation_id, created_at);
CREATE INDEX messages_tenant_time ON messages (tenant_id, created_at DESC);
CREATE INDEX conversations_tenant_time ON conversations (tenant_id, created_at DESC);
```

## 4. Tenant isolation

1. **Application layer:** every query goes through a repository function that requires `tenantId`. No raw queries without it (lint rule + code review).
2. **Database layer:** Row-Level Security on all tenant tables.

```sql
ALTER TABLE chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON chunks
  USING (tenant_id = current_setting('app.tenant_id')::uuid);
-- Each request: SET LOCAL app.tenant_id = '<tenant uuid>' inside a transaction.
```

   The app connects as `yourbot_app` (no `BYPASSRLS`, DML only); migrations run as the owner via
   `DATABASE_URL_UNPOOLED`. Two lookups happen before a tenant is known and go through `SECURITY DEFINER`
   functions that return only the exact match: `yb_resolve_public_key(pk)` and `yb_memberships_for_email(email)`.
   In Neon, create the `yourbot_app` role once (see `packages/db/docker/init-roles.sql`) before migrating.

3. **Tests:** an integration test creates two tenants and asserts no cross-tenant reads for every repository.

## 5. Retrieval query (hybrid)

```sql
WITH vec AS (
  SELECT id, content, document_id, heading_path,
         ROW_NUMBER() OVER (ORDER BY embedding <=> $1) AS r
  FROM chunks
  WHERE tenant_id = $2 AND audience = ANY($3)
  ORDER BY embedding <=> $1 LIMIT 20
), kw AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY ts_rank(tsv, q) DESC) AS r
  FROM chunks, plainto_tsquery('simple', $4) q
  WHERE tenant_id = $2 AND audience = ANY($3) AND tsv @@ q
  LIMIT 20
)
SELECT v.id, v.content, v.document_id, v.heading_path,
       COALESCE(1.0/(60+v.r),0) + COALESCE(1.0/(60+k.r),0) AS score   -- reciprocal rank fusion
FROM vec v LEFT JOIN kw k USING (id)
ORDER BY score DESC
LIMIT 6;
```

## 6. Retention

- Conversations: kept 12 months by default, configurable per tenant.
- Deleted documents: chunks deleted immediately (cascade); original file deleted from storage by the worker.
- Backups: Neon point-in-time restore (7 days minimum) + weekly logical dump.
