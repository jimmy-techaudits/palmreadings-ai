-- Admin page (Dec 2026): contact messages are kept here instead of a Google Sheet.
CREATE TABLE contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  handled_at TEXT              -- set when marked as dealt with on the admin page
);
CREATE INDEX contact_messages_created ON contact_messages (created_at);

-- When feedback was given, so the admin page can list the latest first.
ALTER TABLE readings ADD COLUMN feedback_at TEXT;
