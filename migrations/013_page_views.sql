-- Usage tracking: one row per (day, page kind, page key, visitor), with a view count.
-- `visitor` is an HMAC of the day, IP and user agent under AUTH_SECRET: it changes every
-- day and can't be turned back into an IP, so it counts distinct visitors per day only.
-- No cookies are set. Kinds: stack, records, member, wrapped (key = crew id) and
-- player (key = region/riot id, lowercased).
CREATE TABLE IF NOT EXISTS page_views (
  day      date    NOT NULL,
  kind     text    NOT NULL,
  key      text    NOT NULL,
  visitor  text    NOT NULL,
  views    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (day, kind, key, visitor)
);
CREATE INDEX IF NOT EXISTS page_views_key_idx ON page_views (kind, key, day);
