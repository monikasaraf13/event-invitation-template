CREATE TABLE IF NOT EXISTS registrations (
 id uuid PRIMARY KEY,
 email text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
 data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS registrations_status_date ON registrations(status,created_at DESC);
CREATE TABLE IF NOT EXISTS registration_limits (
 key text PRIMARY KEY,
 count integer NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS notification_outbox (
 id uuid PRIMARY KEY,
 registration_id uuid NOT NULL REFERENCES registrations(id),
 channel text NOT NULL CHECK(channel IN ('email','telegram')),
 event text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sent','failed')),
 attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(registration_id,channel,event)
);
