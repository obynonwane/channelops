-- UP

-- Backup approver for escalation (§7.2)
ALTER TABLE spaces
  ADD COLUMN approval_backup_approver UUID REFERENCES users(id);

-- DOWN
ALTER TABLE spaces DROP COLUMN approval_backup_approver;
