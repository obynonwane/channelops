-- UP
ALTER TABLE inbound_emails ADD COLUMN sender_unverified BOOLEAN NOT NULL DEFAULT false;

-- DOWN
ALTER TABLE inbound_emails DROP COLUMN sender_unverified;
