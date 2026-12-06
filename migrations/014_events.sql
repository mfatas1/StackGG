-- Usage events (clicks inside pages), counted the same way as page_views: one row per
-- (day, event, key, detail, visitor) with a count, visitor = daily HMAC of IP + user
-- agent, no cookies. Events: refresh, player_refresh (sent by the server), tab,
-- synergy_pick, wrapped_slide, wrapped_share, wrapped_copy_link (sent by the browser).
-- key = crew id, or region/riot id for player_refresh; detail = e.g. the tab or slide.
CREATE TABLE IF NOT EXISTS events (
  day      date    NOT NULL,
  event    text    NOT NULL,
  key      text    NOT NULL,
  detail   text    NOT NULL DEFAULT '',
  visitor  text    NOT NULL,
  count    integer NOT NULL DEFAULT 1,
  PRIMARY KEY (day, event, key, detail, visitor)
);
CREATE INDEX IF NOT EXISTS events_key_idx ON events (key, event, day);
