BEGIN;

CREATE TABLE IF NOT EXISTS inquiry_emails (
    email_id SERIAL PRIMARY KEY,
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    email_direction VARCHAR(10) NOT NULL CHECK (email_direction IN ('inbound', 'outbound')),
    email_from VARCHAR(255) NOT NULL,
    email_to VARCHAR(255) NOT NULL,
    email_subject VARCHAR(255) NOT NULL,
    email_body TEXT NOT NULL,
    email_occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    email_logged_by INT REFERENCES users(user_id) ON DELETE RESTRICT,
    source_note_id INT UNIQUE REFERENCES inquiry_notes(note_id) ON DELETE SET NULL
);

ALTER TABLE inquiry_emails
    ADD COLUMN IF NOT EXISTS source_note_id INT UNIQUE REFERENCES inquiry_notes(note_id) ON DELETE SET NULL;

ALTER TABLE inquiry_emails
    ALTER COLUMN email_logged_by DROP NOT NULL;

CREATE INDEX IF NOT EXISTS inquiry_emails_history_idx
    ON inquiry_emails (inquiry_id, email_occurred_at DESC);

INSERT INTO inquiry_emails (
    inquiry_id, email_direction, email_from, email_to, email_subject, email_body,
    email_occurred_at, email_logged_by, source_note_id
)
SELECT n.inquiry_id, 'outbound', 'SR&C (legacy sender address not recorded)',
    regexp_replace(split_part(n.internal_note, E'\n', 1), '^Email sent to ', ''),
    regexp_replace(split_part(n.internal_note, E'\n', 2), '^Subject: ', ''),
    substring(n.internal_note from position(E'\n\n' in n.internal_note) + 2),
    n.note_created_at, n.note_author_id, n.note_id
FROM inquiry_notes n
WHERE n.internal_note LIKE 'Email sent to %'
  AND position(E'\nSubject: ' in n.internal_note) > 0
  AND position(E'\n\n' in n.internal_note) > 0
  AND NOT EXISTS (
      SELECT 1 FROM inquiry_emails e WHERE e.source_note_id = n.note_id
  );

COMMIT;
