-- come.to.gather · core schema
-- Every row carries pid (practitioner id) so one app can hold many practitioners
-- (toyo first, then Hayley and others), each on their own subdomain.

CREATE TABLE practitioners (
  pid         TEXT PRIMARY KEY,           -- 'toyo'
  name        TEXT NOT NULL,              -- 'toyogi'
  email       TEXT,
  hosts       TEXT NOT NULL DEFAULT '',   -- comma list of hostnames that map to this practitioner
  timezone    TEXT NOT NULL DEFAULT 'America/Detroit',
  settings    TEXT NOT NULL DEFAULT '{}', -- JSON: notice_hours, horizon_days, slot_step, cancel_hours, brand…
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE services (
  id           TEXT PRIMARY KEY,
  pid          TEXT NOT NULL REFERENCES practitioners(pid),
  slug         TEXT NOT NULL,
  name         TEXT NOT NULL,
  kicker       TEXT NOT NULL DEFAULT '',
  blurb        TEXT NOT NULL DEFAULT '',
  minutes      INTEGER NOT NULL DEFAULT 60,
  buffer_min   INTEGER NOT NULL DEFAULT 15,
  price_label  TEXT NOT NULL DEFAULT '',
  modes        TEXT NOT NULL DEFAULT '["Online"]',  -- JSON array
  pay_link     TEXT NOT NULL DEFAULT '',            -- Stripe Payment Link (optional)
  forms        TEXT NOT NULL DEFAULT '[]',          -- JSON array of form slugs to fill when booking
  people       INTEGER NOT NULL DEFAULT 1,          -- 2 = asks for a second person's birth details
  active       INTEGER NOT NULL DEFAULT 1,
  sort         INTEGER NOT NULL DEFAULT 0,
  UNIQUE (pid, slug)
);

-- Weekly open hours, in the practitioner's own timezone. weekday 0 = Sunday.
CREATE TABLE availability (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min  INTEGER NOT NULL,   -- minutes after midnight, e.g. 600 = 10:00
  end_min    INTEGER NOT NULL
);

-- Days away (inclusive local dates, YYYY-MM-DD)
CREATE TABLE time_off (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  date_from  TEXT NOT NULL,
  date_to    TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE clients (
  id          TEXT PRIMARY KEY,
  pid         TEXT NOT NULL REFERENCES practitioners(pid),
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',
  pronouns    TEXT NOT NULL DEFAULT '',
  birth_date  TEXT NOT NULL DEFAULT '',
  birth_time  TEXT NOT NULL DEFAULT '',   -- '' when unknown
  birth_place TEXT NOT NULL DEFAULT '',
  profile     TEXT NOT NULL DEFAULT '{}', -- JSON: HD type, profile, typing systems… (filled in by practitioner)
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pid, email)
);

CREATE TABLE bookings (
  id           TEXT PRIMARY KEY,
  pid          TEXT NOT NULL REFERENCES practitioners(pid),
  service_id   TEXT NOT NULL REFERENCES services(id),
  client_id    TEXT NOT NULL REFERENCES clients(id),
  start_utc    TEXT NOT NULL,           -- ISO 8601, UTC
  end_utc      TEXT NOT NULL,
  mode         TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'booked',  -- booked | cancelled | completed | no_show
  paid         INTEGER NOT NULL DEFAULT 0,
  guest        TEXT NOT NULL DEFAULT '{}',      -- JSON: second person for readings for two
  client_note  TEXT NOT NULL DEFAULT '',
  token        TEXT NOT NULL UNIQUE,            -- private link for the client to view / cancel
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  cancelled_at TEXT
);
CREATE INDEX bookings_time ON bookings (pid, start_utc);

-- Intake and consent forms, defined as JSON so each practitioner can shape their own.
CREATE TABLE forms (
  id         TEXT PRIMARY KEY,
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  slug       TEXT NOT NULL,
  title      TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'intake',   -- intake | consent
  intro      TEXT NOT NULL DEFAULT '',
  fields     TEXT NOT NULL DEFAULT '[]',       -- JSON array of {k,label,type,req,opts,help,show}
  agreement  TEXT NOT NULL DEFAULT '',         -- consent text (markdown-ish, paragraphs)
  version    INTEGER NOT NULL DEFAULT 1,
  active     INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pid, slug)
);

CREATE TABLE form_responses (
  id             TEXT PRIMARY KEY,
  pid            TEXT NOT NULL REFERENCES practitioners(pid),
  form_id        TEXT NOT NULL REFERENCES forms(id),
  form_version   INTEGER NOT NULL,
  form_title     TEXT NOT NULL,
  client_id      TEXT NOT NULL REFERENCES clients(id),
  booking_id     TEXT,
  answers        TEXT NOT NULL DEFAULT '{}',
  agreement_text TEXT NOT NULL DEFAULT '',     -- exact text they agreed to, frozen at signing
  signed_name    TEXT NOT NULL DEFAULT '',
  signature_key  TEXT NOT NULL DEFAULT '',     -- R2 key of the drawn signature (PNG)
  signed_at      TEXT NOT NULL DEFAULT (datetime('now')),
  ip             TEXT NOT NULL DEFAULT '',
  user_agent     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX responses_client ON form_responses (pid, client_id);

CREATE TABLE notes (
  id         TEXT PRIMARY KEY,
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  client_id  TEXT NOT NULL REFERENCES clients(id),
  booking_id TEXT,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE files (
  id         TEXT PRIMARY KEY,
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  client_id  TEXT,
  r2_key     TEXT NOT NULL,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL DEFAULT 'application/octet-stream',
  size       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE login_attempts (
  ip   TEXT NOT NULL,
  at   INTEGER NOT NULL
);
CREATE INDEX login_attempts_ip ON login_attempts (ip, at);
