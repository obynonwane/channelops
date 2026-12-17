-- UP
UPDATE legal_holds h
SET record_count = (SELECT count(*) FROM legal_hold_items i WHERE i.hold_id = h.id);

-- DOWN
-- The inflated counts cannot be restored and were wrong; nothing to reverse.
SELECT 1;
