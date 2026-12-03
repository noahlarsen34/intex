-- Store business hours with hundredth-hour precision across older databases.
BEGIN;

ALTER TABLE field_entries
    ALTER COLUMN hours_worked TYPE DECIMAL(10, 2)
    USING hours_worked::DECIMAL(10, 2);

COMMIT;
