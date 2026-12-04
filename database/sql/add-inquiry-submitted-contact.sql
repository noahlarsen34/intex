BEGIN;

ALTER TABLE public.inquiries ADD COLUMN IF NOT EXISTS submitted_contact JSONB;

COMMIT;
