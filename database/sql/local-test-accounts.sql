-- Use only in your local development database.
INSERT INTO users (role_id, first_name, last_name, email, password_hash)
SELECT roles.role_id, accounts.first_name, 'Test', accounts.email, accounts.password_hash
FROM (VALUES
    ('Admin', 'Admin', 'admin.test@srca.example', '$2b$12$bp0kDH6GBJBMgr4jZ.y9EeSEZ5wtW/k1lws80aNicFPuSFPcMhHIC'),
    ('Field Worker', 'Field', 'field.test@srca.example', '$2b$12$usW.vpUCOYzRqCoy7d2LguvsV9Wbu2vBzsiuQkL/PK2zReuPJe/ce')
) AS accounts(role_name, first_name, email, password_hash)
JOIN roles ON roles.role_name = accounts.role_name
ON CONFLICT (email) DO NOTHING;
