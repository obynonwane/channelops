-- UP
CREATE TABLE blog_posts (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title            TEXT NOT NULL,
  slug             TEXT NOT NULL,
  excerpt          TEXT,
  content_html     TEXT NOT NULL DEFAULT '',
  author_name      TEXT NOT NULL DEFAULT 'ChannelOps Team',
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  featured_image_url TEXT,
  tags             TEXT[] NOT NULL DEFAULT '{}',
  read_time_minutes INTEGER NOT NULL DEFAULT 3,
  published_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX blog_posts_slug ON blog_posts(slug);
CREATE INDEX blog_posts_status_published ON blog_posts(status, published_at DESC);

-- DOWN
DROP TABLE blog_posts;
