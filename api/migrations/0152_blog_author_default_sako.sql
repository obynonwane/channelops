-- UP
ALTER TABLE blog_posts ALTER COLUMN author_name SET DEFAULT 'Sako Team';
UPDATE blog_posts SET author_name = 'Sako Team' WHERE author_name = 'ChannelOps Team';

-- DOWN
ALTER TABLE blog_posts ALTER COLUMN author_name SET DEFAULT 'ChannelOps Team';
UPDATE blog_posts SET author_name = 'ChannelOps Team' WHERE author_name = 'Sako Team';
