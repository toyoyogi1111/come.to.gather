-- Toyogi membership ($7 a month) and Your Circle (saved charts for the people you love)

CREATE TABLE members (
  id           TEXT PRIMARY KEY,                 -- mb_…
  pid          TEXT NOT NULL REFERENCES practitioners(pid),
  token        TEXT NOT NULL UNIQUE,             -- private member link (the app opens /#m=<token>)
  name         TEXT NOT NULL DEFAULT '',
  email        TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending',  -- pending | active | ended
  kind         TEXT NOT NULL DEFAULT 'member',   -- member (paid through Stripe) | gift (given by the practitioner)
  stripe_customer     TEXT NOT NULL DEFAULT '',
  stripe_subscription TEXT NOT NULL DEFAULT '',
  birth        TEXT NOT NULL DEFAULT '',         -- JSON: the member's own birth details
  note         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX members_sub ON members (stripe_subscription);
CREATE INDEX members_email ON members (pid, email);

CREATE TABLE circle (
  id         TEXT PRIMARY KEY,                   -- cp_…
  pid        TEXT NOT NULL REFERENCES practitioners(pid),
  member_id  TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  relation   TEXT NOT NULL DEFAULT '',           -- partner, kid, friend… in the member's own words
  birth      TEXT NOT NULL DEFAULT '{}',         -- JSON: { date, time, noTime, place: { label, lat, lon, tz } }
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX circle_member ON circle (member_id);
