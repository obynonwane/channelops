import Link from 'next/link';
import { PublicPage } from '../../components/PublicLayout';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = 'var(--color-brand)';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';
const PAGE_SIZE = 12;

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  authorName: string;
  tags: string[];
  readTimeMinutes: number;
  publishedAt: string;
  featured: boolean;
  featuredImageUrl: string | null;
}

async function getPosts(page: number, tag?: string): Promise<{ posts: BlogPost[]; total: number }> {
  try {
    const apiUrl = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
    const offset = (page - 1) * PAGE_SIZE;
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
    if (tag) params.set('tag', tag);
    const res = await fetch(`${apiUrl}/api/blog?${params.toString()}`, { next: { revalidate: 60 } });
    if (!res.ok) return { posts: [], total: 0 };
    return (await res.json()) as { posts: BlogPost[]; total: number };
  } catch {
    return { posts: [], total: 0 };
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

const KNOWN_TAGS = ['Product', 'Engineering', 'Company', 'Guide', 'Announcement'];

export default async function BlogPage({ searchParams }: { searchParams: Promise<{ tag?: string; page?: string }> }) {
  const { tag, page: pageStr } = await searchParams;
  const page = Math.max(1, parseInt(pageStr ?? '1', 10) || 1);
  const activeTag = tag?.trim() || undefined;

  const { posts, total } = await getPosts(page, activeTag);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // The first post acts as the featured hero only on page 1 with no tag filter
  const showHero = page === 1 && !activeTag && posts.length > 0 && posts[0]?.featured === true;
  const heroPost = showHero ? posts[0] : null;
  const gridPosts = showHero ? posts.slice(1) : posts;

  function tagLink(t: string) {
    return activeTag === t ? '/blog' : `/blog?tag=${encodeURIComponent(t)}`;
  }

  return (
    <PublicPage>
      <style>{`
        .blog-card {
          background: #fff;
          border: 1px solid ${BORDER};
          border-radius: 10px;
          padding: 28px;
          height: 100%;
          box-sizing: border-box;
          transition: box-shadow 0.15s, border-color 0.15s, transform 0.15s;
          display: flex;
          flex-direction: column;
        }
        .blog-card:hover, .blog-hero:hover {
          box-shadow: 0 4px 20px rgba(0,0,0,0.08);
          border-color: #C8C4BE;
          transform: translateY(-2px);
        }
        .tag-chip {
          font-family: ${INTER};
          font-size: 11px;
          font-weight: 600;
          color: ${ACCENT};
          background: var(--color-brand-light);
          padding: 3px 8px;
          border-radius: 4px;
          letter-spacing: 0.03em;
          text-decoration: none;
          transition: background 0.1s;
          cursor: pointer;
          border: none;
        }
        .tag-chip:hover { background: #FDDCC8; }
        .tag-chip.active { background: ${ACCENT}; color: #fff; }
        .tag-chip.all-chip { background: ${BORDER}; color: ${MED}; }
        .tag-chip.all-chip:hover { background: #D1CCC4; }
        .tag-chip.all-chip.active { background: ${INK}; color: #fff; }
      `}</style>

      {/* Hero */}
      <section style={{ maxWidth: 760, margin: '0 auto', padding: '80px 24px 48px', textAlign: 'center' }}>
        <p
          style={{
            fontFamily: INTER,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: ACCENT,
            marginBottom: 16,
          }}
        >
          Blog
        </p>
        <h1
          style={{
            fontFamily: DISPLAY_FONT,
            fontSize: 'clamp(32px,4.5vw,52px)',
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: '-0.025em',
            color: INK,
            margin: '0 0 20px',
          }}
        >
          Thoughts on partner communication
        </h1>
        <p style={{ fontFamily: INTER, fontSize: 17, color: MED, lineHeight: 1.7, margin: 0 }}>
          Guides, product updates, and ideas for teams managing large partner networks.
        </p>
      </section>

      <section style={{ maxWidth: 1060, margin: '0 auto', padding: '0 24px 100px' }}>
        {/* Tag filter bar */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 36, alignItems: 'center' }}>
          <Link href="/blog" className={`tag-chip all-chip${!activeTag ? ' active' : ''}`}>
            All
          </Link>
          {KNOWN_TAGS.map((t) => (
            <Link key={t} href={tagLink(t)} className={`tag-chip${activeTag === t ? ' active' : ''}`}>
              {t}
            </Link>
          ))}
        </div>

        {/* Featured hero card */}
        {heroPost && (
          <Link href={`/blog/${heroPost.slug}`} style={{ textDecoration: 'none', display: 'block', marginBottom: 32 }}>
            <article
              className="blog-hero"
              style={{
                background: '#fff',
                border: `1px solid ${BORDER}`,
                borderRadius: 12,
                overflow: 'hidden',
                display: 'grid',
                gridTemplateColumns: heroPost.featuredImageUrl ? '1fr 420px' : '1fr',
                transition: 'box-shadow 0.15s, border-color 0.15s, transform 0.15s',
              }}
            >
              <div style={{ padding: '36px 40px' }}>
                <div style={{ display: 'flex', gap: 6, marginBottom: 16, alignItems: 'center' }}>
                  <span
                    style={{
                      fontFamily: INTER,
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#fff',
                      background: ACCENT,
                      padding: '3px 10px',
                      borderRadius: 4,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Featured
                  </span>
                  {heroPost.tags.slice(0, 2).map((t) => (
                    <span
                      key={t}
                      style={{
                        fontFamily: INTER,
                        fontSize: 11,
                        fontWeight: 600,
                        color: ACCENT,
                        background: 'var(--color-brand-light)',
                        padding: '3px 8px',
                        borderRadius: 4,
                        letterSpacing: '0.03em',
                      }}
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <h2
                  style={{
                    fontFamily: DISPLAY_FONT,
                    fontSize: 'clamp(22px,3vw,32px)',
                    fontWeight: 700,
                    color: INK,
                    lineHeight: 1.2,
                    margin: '0 0 14px',
                    letterSpacing: '-0.02em',
                  }}
                >
                  {heroPost.title}
                </h2>
                {heroPost.excerpt && (
                  <p style={{ fontFamily: INTER, fontSize: 15, color: MED, lineHeight: 1.7, margin: '0 0 24px' }}>
                    {heroPost.excerpt}
                  </p>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontFamily: INTER, fontSize: 13, color: SUB, fontWeight: 500 }}>
                    {heroPost.authorName}
                  </span>
                  <span style={{ color: BORDER }}>·</span>
                  <span style={{ fontFamily: INTER, fontSize: 13, color: SUB }}>
                    {formatDate(heroPost.publishedAt)}
                  </span>
                  <span style={{ color: BORDER }}>·</span>
                  <span style={{ fontFamily: INTER, fontSize: 13, color: SUB }}>
                    {heroPost.readTimeMinutes} min read
                  </span>
                </div>
              </div>
              {heroPost.featuredImageUrl && (
                <div style={{ overflow: 'hidden', maxHeight: 320 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={heroPost.featuredImageUrl}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}
            </article>
          </Link>
        )}

        {/* Posts grid */}
        {gridPosts.length === 0 && !heroPost ? (
          <div
            style={{
              textAlign: 'center',
              padding: '80px 24px',
              border: `1px dashed ${BORDER}`,
              borderRadius: 12,
            }}
          >
            <p style={{ fontFamily: INTER, fontSize: 15, color: SUB, margin: '0 0 12px' }}>
              {activeTag ? `No posts tagged "${activeTag}" yet.` : 'No posts published yet — check back soon.'}
            </p>
            {activeTag && (
              <Link href="/blog" style={{ fontFamily: INTER, fontSize: 13, color: ACCENT, textDecoration: 'none' }}>
                View all posts →
              </Link>
            )}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: 24,
            }}
          >
            {gridPosts.map((post) => (
              <Link key={post.id} href={`/blog/${post.slug}`} style={{ textDecoration: 'none', display: 'block' }}>
                <article className="blog-card">
                  {post.tags.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                      {post.tags.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          style={{
                            fontFamily: INTER,
                            fontSize: 11,
                            fontWeight: 600,
                            color: ACCENT,
                            background: 'var(--color-brand-light)',
                            padding: '3px 8px',
                            borderRadius: 4,
                            letterSpacing: '0.03em',
                          }}
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  <h2
                    style={{
                      fontFamily: DISPLAY_FONT,
                      fontSize: 20,
                      fontWeight: 700,
                      color: INK,
                      lineHeight: 1.25,
                      margin: '0 0 10px',
                    }}
                  >
                    {post.title}
                  </h2>
                  {post.excerpt && (
                    <p
                      style={{
                        fontFamily: INTER,
                        fontSize: 14,
                        color: SUB,
                        lineHeight: 1.65,
                        margin: '0 0 20px',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {post.excerpt}
                    </p>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 'auto' }}>
                    <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>{post.authorName}</span>
                    <span style={{ color: BORDER }}>·</span>
                    <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>{formatDate(post.publishedAt)}</span>
                    <span style={{ color: BORDER }}>·</span>
                    <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>{post.readTimeMinutes} min read</span>
                  </div>
                </article>
              </Link>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 48 }}>
            {page > 1 && (
              <Link
                href={`/blog?${new URLSearchParams({ ...(activeTag ? { tag: activeTag } : {}), page: String(page - 1) }).toString()}`}
                style={{
                  fontFamily: INTER,
                  fontSize: 13,
                  fontWeight: 500,
                  color: MED,
                  padding: '8px 16px',
                  border: `1px solid ${BORDER}`,
                  borderRadius: 6,
                  textDecoration: 'none',
                  background: '#fff',
                  transition: 'border-color 0.1s',
                }}
              >
                ← Previous
              </Link>
            )}
            <span style={{ fontFamily: INTER, fontSize: 13, color: SUB }}>
              Page {page} of {totalPages}
            </span>
            {page < totalPages && (
              <Link
                href={`/blog?${new URLSearchParams({ ...(activeTag ? { tag: activeTag } : {}), page: String(page + 1) }).toString()}`}
                style={{
                  fontFamily: INTER,
                  fontSize: 13,
                  fontWeight: 500,
                  color: MED,
                  padding: '8px 16px',
                  border: `1px solid ${BORDER}`,
                  borderRadius: 6,
                  textDecoration: 'none',
                  background: '#fff',
                  transition: 'border-color 0.1s',
                }}
              >
                Next →
              </Link>
            )}
          </div>
        )}
      </section>
    </PublicPage>
  );
}
