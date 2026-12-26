CREATE TABLE IF NOT EXISTS settings (
  id int PRIMARY KEY CHECK (id=1), password text
);
CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY, expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  spec jsonb NOT NULL, revision int NOT NULL DEFAULT 1, active int,
  updated timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS releases (
  agent uuid REFERENCES agents NOT NULL, version int NOT NULL,
  spec jsonb NOT NULL, model text, binding text,
  created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(agent,version)
);
CREATE TABLE IF NOT EXISTS runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), agent uuid REFERENCES agents NOT NULL,
  version int, spec jsonb NOT NULL, input text NOT NULL, expected text,
  status text NOT NULL DEFAULT 'queued', output text NOT NULL DEFAULT '',
  events text[] NOT NULL DEFAULT '{}', created timestamptz NOT NULL DEFAULT clock_timestamp(),
  model text, binding text, arguments jsonb,
  FOREIGN KEY(agent,version) REFERENCES releases(agent,version)
);
CREATE INDEX IF NOT EXISTS runs_by_date ON runs (created DESC);
CREATE TABLE IF NOT EXISTS skills (
  name text PRIMARY KEY, body text NOT NULL
);

CREATE TABLE IF NOT EXISTS library (
  kind text NOT NULL, name text NOT NULL, body text NOT NULL,
  revision int NOT NULL DEFAULT 1, PRIMARY KEY(kind,name)
);
ALTER TABLE settings ADD COLUMN IF NOT EXISTS library_migrated boolean NOT NULL DEFAULT false;
WITH upgraded AS (
  UPDATE settings SET library_migrated=true WHERE NOT library_migrated RETURNING id
)
INSERT INTO library(kind,name,body)
SELECT 'skill',name,body FROM skills WHERE EXISTS(SELECT FROM upgraded)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL, agent uuid REFERENCES agents, generation int NOT NULL DEFAULT 1,
  turns jsonb NOT NULL, pending jsonb, updated timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE runs ADD COLUMN IF NOT EXISTS parent uuid REFERENCES runs;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS comparison uuid REFERENCES runs;
CREATE INDEX IF NOT EXISTS runs_by_agent ON runs(agent,created DESC);
