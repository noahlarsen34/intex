BEGIN;

CREATE TABLE IF NOT EXISTS public.app_sessions (
    sid VARCHAR(255) PRIMARY KEY,
    sess JSONB NOT NULL,
    expire TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS app_sessions_expire_idx
    ON public.app_sessions (expire);

COMMIT;
