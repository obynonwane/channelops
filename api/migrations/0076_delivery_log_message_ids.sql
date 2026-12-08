-- UP
-- A Telegram announcement that is long goes out as several messages. messageId keeps the first; message_ids keeps
-- every one in order, so a correction can edit each part. NULL means the delivery was sent before this column
-- existed or on a platform that sends one message.
ALTER TABLE delivery_log ADD COLUMN message_ids TEXT[];

-- DOWN
ALTER TABLE delivery_log DROP COLUMN IF EXISTS message_ids;
