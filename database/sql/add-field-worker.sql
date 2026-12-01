BEGIN;
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_role_name_check;
ALTER TABLE roles ADD CONSTRAINT roles_role_name_check
    CHECK (role_name IN ('Admin', 'Editor', 'Viewer', 'Field Worker'));
INSERT INTO roles (role_name, role_description)
VALUES ('Field Worker', 'Field workspace access')
ON CONFLICT (role_name) DO NOTHING;
COMMIT;
