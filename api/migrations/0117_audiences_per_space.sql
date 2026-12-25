-- UP
ALTER TABLE audiences ADD COLUMN space_id UUID REFERENCES spaces(id) ON DELETE CASCADE;
DROP INDEX IF EXISTS audiences_org_name_idx;

DROP TABLE IF EXISTS pg_temp.audience_needs;
DROP TABLE IF EXISTS pg_temp.audience_copies;

CREATE TEMP TABLE audience_needs (
  audience_id UUID NOT NULL,
  space_id    UUID NOT NULL,
  PRIMARY KEY (audience_id, space_id)
);

INSERT INTO audience_needs (audience_id, space_id)
SELECT DISTINCT ca.audience_id, cs.space_id
FROM channel_audiences ca
JOIN channels c ON c.id = ca.channel_id AND c.env = 'live'
JOIN channel_space_assignments cs ON cs.channel_id = c.id
ON CONFLICT DO NOTHING;

INSERT INTO audience_needs (audience_id, space_id)
SELECT DISTINCT aa.audience_id, a.space_id
FROM announcement_audiences aa
JOIN announcements a ON a.id = aa.announcement_id
ON CONFLICT DO NOTHING;

INSERT INTO audience_needs (audience_id, space_id)
SELECT au.id, (SELECT s.id FROM spaces s WHERE s.org_id = au.org_id ORDER BY s.created_at, s.id LIMIT 1)
FROM audiences au
WHERE NOT EXISTS (SELECT 1 FROM audience_needs n WHERE n.audience_id = au.id)
  AND EXISTS (SELECT 1 FROM spaces s WHERE s.org_id = au.org_id)
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE audience_copies (
  old_id   UUID NOT NULL,
  space_id UUID NOT NULL,
  new_id   UUID NOT NULL,
  PRIMARY KEY (old_id, space_id)
);

INSERT INTO audience_copies (old_id, space_id, new_id)
SELECT n.audience_id,
       n.space_id,
       CASE WHEN row_number() OVER (PARTITION BY n.audience_id ORDER BY sp.created_at, sp.id) = 1
            THEN n.audience_id ELSE gen_random_uuid() END
FROM audience_needs n
JOIN spaces sp ON sp.id = n.space_id;

INSERT INTO audiences (id, org_id, name, created_by, created_at, space_id)
SELECT cp.new_id, au.org_id, au.name, au.created_by, au.created_at, cp.space_id
FROM audience_copies cp
JOIN audiences au ON au.id = cp.old_id
WHERE cp.new_id <> cp.old_id;

UPDATE audiences au SET space_id = cp.space_id
FROM audience_copies cp
WHERE cp.new_id = cp.old_id AND au.id = cp.old_id;

INSERT INTO channel_audiences (channel_id, audience_id)
SELECT DISTINCT ca.channel_id, cp.new_id
FROM channel_audiences ca
JOIN channel_space_assignments cs ON cs.channel_id = ca.channel_id
JOIN audience_copies cp ON cp.old_id = ca.audience_id AND cp.space_id = cs.space_id
ON CONFLICT DO NOTHING;

DELETE FROM channel_audiences ca
USING audiences au
WHERE au.id = ca.audience_id
  AND NOT EXISTS (
    SELECT 1 FROM channel_space_assignments cs
    WHERE cs.channel_id = ca.channel_id AND cs.space_id = au.space_id
  );

UPDATE announcement_audiences aa SET audience_id = cp.new_id
FROM announcements a, audience_copies cp
WHERE a.id = aa.announcement_id
  AND cp.old_id = aa.audience_id
  AND cp.space_id = a.space_id
  AND cp.new_id <> aa.audience_id;

INSERT INTO connection_audiences (connection_id, audience_id, org_id)
SELECT cx.connection_id, cp.new_id, cx.org_id
FROM connection_audiences cx
JOIN audience_copies cp ON cp.old_id = cx.audience_id
ON CONFLICT DO NOTHING;

DELETE FROM audiences WHERE space_id IS NULL;
ALTER TABLE audiences ALTER COLUMN space_id SET NOT NULL;
CREATE UNIQUE INDEX audiences_space_name_idx ON audiences (space_id, lower(name));
CREATE INDEX audiences_org_idx ON audiences (org_id);
DROP TABLE pg_temp.audience_needs;
DROP TABLE pg_temp.audience_copies;

-- DOWN
DROP TABLE IF EXISTS pg_temp.audience_keep;
CREATE TEMP TABLE audience_keep (
  copy_id UUID PRIMARY KEY,
  keep_id UUID NOT NULL
);

INSERT INTO audience_keep (copy_id, keep_id)
SELECT id, first_value(id) OVER (PARTITION BY org_id, lower(name) ORDER BY created_at, id)
FROM audiences;

INSERT INTO channel_audiences (channel_id, audience_id)
SELECT DISTINCT ca.channel_id, k.keep_id
FROM channel_audiences ca
JOIN audience_keep k ON k.copy_id = ca.audience_id
WHERE k.copy_id <> k.keep_id
ON CONFLICT DO NOTHING;
DELETE FROM channel_audiences ca USING audience_keep k WHERE k.copy_id = ca.audience_id AND k.copy_id <> k.keep_id;

INSERT INTO announcement_audiences (announcement_id, audience_id)
SELECT DISTINCT aa.announcement_id, k.keep_id
FROM announcement_audiences aa
JOIN audience_keep k ON k.copy_id = aa.audience_id
WHERE k.copy_id <> k.keep_id
ON CONFLICT DO NOTHING;
DELETE FROM announcement_audiences aa USING audience_keep k WHERE k.copy_id = aa.audience_id AND k.copy_id <> k.keep_id;

INSERT INTO connection_audiences (connection_id, audience_id, org_id)
SELECT DISTINCT cx.connection_id, k.keep_id, cx.org_id
FROM connection_audiences cx
JOIN audience_keep k ON k.copy_id = cx.audience_id
WHERE k.copy_id <> k.keep_id
ON CONFLICT DO NOTHING;
DELETE FROM connection_audiences cx USING audience_keep k WHERE k.copy_id = cx.audience_id AND k.copy_id <> k.keep_id;

DELETE FROM audiences au USING audience_keep k WHERE k.copy_id = au.id AND k.copy_id <> k.keep_id;

DROP INDEX IF EXISTS audiences_space_name_idx;
DROP INDEX IF EXISTS audiences_org_idx;
ALTER TABLE audiences DROP COLUMN space_id;
CREATE UNIQUE INDEX audiences_org_name_idx ON audiences (org_id, lower(name));
DROP TABLE pg_temp.audience_keep;
