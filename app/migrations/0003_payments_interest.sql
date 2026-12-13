-- Stripe payment reference on bookings, and waitlist / interest sign-ups
ALTER TABLE bookings ADD COLUMN paid_ref TEXT NOT NULL DEFAULT '';

CREATE TABLE interest (
  id         TEXT PRIMARY KEY,
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  topic      TEXT NOT NULL,            -- e.g. 'wait-integration', 'wait-circle', 'wait-ikigai'
  topic_name TEXT NOT NULL DEFAULT '',
  name       TEXT NOT NULL DEFAULT '',
  email      TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pid, topic, email)
);
