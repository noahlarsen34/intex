BEGIN;

ALTER TABLE public.inquiries
    ADD COLUMN IF NOT EXISTS overdue_reminder_sent_at TIMESTAMPTZ;

COMMIT;
