BEGIN;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS cognito_sub TEXT,
    ALTER COLUMN password_hash DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_unique ON users (cognito_sub);

COMMIT;
