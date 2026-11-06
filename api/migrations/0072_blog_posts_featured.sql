-- UP
ALTER TABLE blog_posts ADD COLUMN featured BOOLEAN NOT NULL DEFAULT false;

-- DOWN
ALTER TABLE blog_posts DROP COLUMN featured;
