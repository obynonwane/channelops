-- UP
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_space_id_fkey;
ALTER TABLE audit_log
  ADD CONSTRAINT audit_log_space_id_fkey
  FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE SET NULL;

-- DOWN
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_space_id_fkey;
ALTER TABLE audit_log
  ADD CONSTRAINT audit_log_space_id_fkey
  FOREIGN KEY (space_id) REFERENCES spaces(id);
