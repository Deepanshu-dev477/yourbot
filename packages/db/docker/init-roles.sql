-- Local only: the least-privilege role the app connects as (subject to RLS, cannot alter schema).
-- In Neon, create the same role once from the console and put it in DATABASE_URL.
CREATE ROLE yourbot_app LOGIN PASSWORD 'yourbot_app' NOSUPERUSER NOBYPASSRLS;
