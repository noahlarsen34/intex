-- Store GPS fix quality and timestamp with field entry coordinates.
BEGIN;

ALTER TABLE public.field_entries
    ADD COLUMN IF NOT EXISTS gps_accuracy_m DECIMAL(8, 2),
    ADD COLUMN IF NOT EXISTS gps_captured_at TIMESTAMPTZ;

COMMIT;
