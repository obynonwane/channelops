-- UP

CREATE TABLE whatsapp_templates (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID        NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  connection_id    UUID        NOT NULL REFERENCES platform_connections(id) ON DELETE CASCADE,
  template_name    TEXT        NOT NULL,
  template_id      TEXT,
  language         TEXT        NOT NULL DEFAULT 'en_US',
  category         TEXT        NOT NULL DEFAULT 'MARKETING',
  status           TEXT        NOT NULL DEFAULT 'PENDING',
  header_text      TEXT,
  body_text        TEXT        NOT NULL,
  footer_text      TEXT,
  rejection_reason TEXT,
  meta_synced_at   TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX wa_templates_org_idx ON whatsapp_templates (org_id, status);
CREATE INDEX wa_templates_conn_idx ON whatsapp_templates (connection_id);

INSERT INTO schema_migrations (version, applied_by)
VALUES ('0030_whatsapp_templates', 'migration');

-- DOWN

DROP INDEX IF EXISTS wa_templates_conn_idx;
DROP INDEX IF EXISTS wa_templates_org_idx;
DROP TABLE IF EXISTS whatsapp_templates;
DELETE FROM schema_migrations WHERE version = '0030_whatsapp_templates';
