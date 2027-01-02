-- UP
ALTER TABLE blog_posts ALTER COLUMN author_name SET DEFAULT 'Sako Team';

-- DOWN
ALTER TABLE blog_posts ALTER COLUMN author_name SET DEFAULT 'ChannelOps Team';
