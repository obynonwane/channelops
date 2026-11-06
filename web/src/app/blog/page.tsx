import Link from 'next/link';
import { PublicPage } from '../../components/PublicLayout';

const INK     = '#0F0E0C';
const MED     = '#3D3B38';
const SUB     = '#6B6560';
const BORDER  = '#E0DDD7';
const ACCENT  = '#C84000';
const INTER   = "'Inter', system-ui, sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  authorName: string;
  tags: string[];
  readTimeMinutes: number;
  publishedAt: string;
}

async function getPosts(): Promise<BlogPost[]> {
  try {
    const apiUrl = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
    const res = await fetch(`${apiUrl}/api/blog?limit=20`, { next: { revalidate: 60 } });
    if (!res.ok) return [];
    const data = await res.json() as { posts: BlogPost[] };
    return data.posts ?? [];
  } catch {
    return [];
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default async function BlogPage() {
  const posts = await getPosts();

  return (
    <PublicPage>
      {/* Hero */}
      <section style={{ maxWidth: 760, margin: '0 auto', padding: '80px 24px 48px', textAlign: 'center' }}>
        <p style={{ fontFamily: INTER, fontSize: 12, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: ACCENT, marginBottom: 16 }}>
          Blog
        </p>
        <h1 style={{ fontFamily: FRAUNCES, fontSize: 'clamp(32px,4.5vw,52px)', fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.025em', color: INK, margin: '0 0 20px' }}>
          Thoughts on partner communication
        </h1>
        <p style={{ fontFamily: INTER, fontSize: 17, color: MED, lineHeight: 1.7, margin: 0 }}>
          Guides, product updates, and ideas for teams managing large partner networks.
        </p>
      </section>

      {/* Posts grid */}
      <section style={{ maxWidth: 1060, margin: '0 auto', padding: '0 24px 100px' }}>
        {posts.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '80px 24px',
            border: `1px dashed ${BORDER}`, borderRadius: 12,
          }}>
            <p style={{ fontFamily: INTER, fontSize: 15, color: SUB, margin: 0 }}>
              No posts published yet — check back soon.
            </p>
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 24,
          }}>
            {posts.map(post => (
              <Link key={post.id} href={`/blog/${post.slug}`} style={{ textDecoration: 'none', display: 'block' }}>
                <article style={{
                  background: '#fff',
                  border: `1px solid ${BORDER}`,
                  borderRadius: 10,
                  padding: 28,
                  height: '100%',
                  boxSizing: 'border-box',
                  transition: 'box-shadow 0.15s, border-color 0.15s',
                }}
                  onMouseEnter={undefined}
                >
                  {/* Tags */}
                  {post.tags.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                      {post.tags.slice(0, 3).map(tag => (
                        <span key={tag} style={{
                          fontFamily: INTER, fontSize: 11, fontWeight: 600,
                          color: ACCENT, background: '#FEF0E7',
                          padding: '3px 8px', borderRadius: 4,
                          letterSpacing: '0.03em',
                        }}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <h2 style={{
                    fontFamily: FRAUNCES, fontSize: 20, fontWeight: 700,
                    color: INK, lineHeight: 1.25, margin: '0 0 10px',
                  }}>
                    {post.title}
                  </h2>

                  {post.excerpt && (
                    <p style={{
                      fontFamily: INTER, fontSize: 14, color: SUB,
                      lineHeight: 1.65, margin: '0 0 20px',
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}>
                      {post.excerpt}
                    </p>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 'auto' }}>
                    <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>
                      {post.authorName}
                    </span>
                    <span style={{ color: BORDER }}>·</span>
                    <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>
                      {formatDate(post.publishedAt)}
                    </span>
                    <span style={{ color: BORDER }}>·</span>
                    <span style={{ fontFamily: INTER, fontSize: 12, color: SUB }}>
                      {post.readTimeMinutes} min read
                    </span>
                  </div>
                </article>
              </Link>
            ))}
          </div>
        )}
      </section>
    </PublicPage>
  );
}
