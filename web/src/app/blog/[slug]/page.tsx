import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = 'var(--color-brand)';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  contentHtml: string;
  authorName: string;
  tags: string[];
  readTimeMinutes: number;
  publishedAt: string;
  featuredImageUrl: string | null;
}

async function getPost(slug: string): Promise<BlogPost | null> {
  try {
    const apiUrl = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
    const res = await fetch(`${apiUrl}/api/blog/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return ((await res.json()) as { post: BlogPost }).post;
  } catch {
    return null;
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default async function BlogPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound();

  return (
    <PublicPage>
      <article>
        {/* Hero */}
        <header style={{ maxWidth: 760, margin: '0 auto', padding: '72px 24px 48px', textAlign: 'center' }}>
          {post.tags.length > 0 && (
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 20 }}>
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    fontFamily: INTER,
                    fontSize: 11,
                    fontWeight: 600,
                    color: ACCENT,
                    background: 'var(--color-brand-light)',
                    padding: '3px 10px',
                    borderRadius: 4,
                    letterSpacing: '0.03em',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
          <h1
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 'clamp(28px, 4vw, 48px)',
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: '-0.025em',
              color: INK,
              margin: '0 0 20px',
            }}
          >
            {post.title}
          </h1>
          {post.excerpt && (
            <p style={{ fontFamily: INTER, fontSize: 18, color: MED, lineHeight: 1.65, margin: '0 0 28px' }}>
              {post.excerpt}
            </p>
          )}
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: INTER, fontSize: 13, color: SUB, fontWeight: 500 }}>{post.authorName}</span>
            <span style={{ color: BORDER }}>·</span>
            <time style={{ fontFamily: INTER, fontSize: 13, color: SUB }} dateTime={post.publishedAt}>
              {formatDate(post.publishedAt)}
            </time>
            <span style={{ color: BORDER }}>·</span>
            <span style={{ fontFamily: INTER, fontSize: 13, color: SUB }}>{post.readTimeMinutes} min read</span>
          </div>
        </header>

        {/* Featured image */}
        {post.featuredImageUrl && (
          <div style={{ maxWidth: 900, margin: '0 auto 48px', padding: '0 24px' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.featuredImageUrl}
              alt=""
              style={{ width: '100%', borderRadius: 10, border: `1px solid ${BORDER}`, display: 'block' }}
            />
          </div>
        )}

        {/* Divider */}
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '0 24px', borderBottom: `1px solid ${BORDER}` }} />

        {/* Content */}
        <div
          style={{ maxWidth: 760, margin: '0 auto', padding: '48px 24px 80px' }}
          dangerouslySetInnerHTML={{ __html: post.contentHtml }}
          className="blog-content"
        />

        {/* Back link */}
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '0 24px 80px' }}>
          <Link
            href="/blog"
            style={{
              fontFamily: INTER,
              fontSize: 14,
              fontWeight: 500,
              color: ACCENT,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            ← Back to blog
          </Link>
        </div>
      </article>

      {/* Blog content styles */}
      <style>{`
        .blog-content {
          font-family: ${INTER};
          font-size: 17px;
          line-height: 1.75;
          color: ${MED};
        }
        .blog-content h1, .blog-content h2, .blog-content h3,
        .blog-content h4, .blog-content h5, .blog-content h6 {
          font-family: ${DISPLAY_FONT};
          color: ${INK};
          line-height: 1.25;
          margin: 2em 0 0.75em;
          letter-spacing: -0.015em;
        }
        .blog-content h1 { font-size: 36px; }
        .blog-content h2 { font-size: 28px; }
        .blog-content h3 { font-size: 22px; }
        .blog-content h4 { font-size: 18px; }
        .blog-content p { margin: 0 0 1.4em; }
        .blog-content a { color: ${ACCENT}; text-decoration: underline; }
        .blog-content a:hover { opacity: 0.8; }
        .blog-content strong { color: ${INK}; font-weight: 600; }
        .blog-content ul, .blog-content ol { padding-left: 1.6em; margin: 0 0 1.4em; }
        .blog-content li { margin-bottom: 0.4em; }
        .blog-content blockquote {
          border-left: 3px solid ${ACCENT};
          margin: 0 0 1.4em;
          padding: 2px 0 2px 20px;
          color: ${SUB};
          font-style: italic;
        }
        .blog-content code {
          font-family: 'SF Mono', 'Fira Code', monospace;
          font-size: 0.875em;
          background: #F0EEE9;
          border: 1px solid ${BORDER};
          border-radius: 4px;
          padding: 1px 6px;
          color: ${INK};
        }
        .blog-content pre {
          background: #0D0B09;
          border-radius: 8px;
          padding: 20px 24px;
          overflow-x: auto;
          margin: 0 0 1.4em;
        }
        .blog-content pre code {
          background: none;
          border: none;
          padding: 0;
          color: #E8E5DF;
          font-size: 14px;
        }
        .blog-content hr {
          border: none;
          border-top: 1px solid ${BORDER};
          margin: 2em 0;
        }
        .blog-content img {
          max-width: 100%;
          border-radius: 8px;
          border: 1px solid ${BORDER};
          margin: 1em 0;
        }
        .blog-content table {
          width: 100%;
          border-collapse: collapse;
          margin: 0 0 1.4em;
          font-size: 15px;
        }
        .blog-content th {
          background: #F0EEE9;
          font-weight: 600;
          color: ${INK};
          border: 1px solid ${BORDER};
          padding: 10px 14px;
          text-align: left;
        }
        .blog-content td {
          border: 1px solid ${BORDER};
          padding: 10px 14px;
        }
      `}</style>
    </PublicPage>
  );
}
