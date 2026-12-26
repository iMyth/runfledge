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
