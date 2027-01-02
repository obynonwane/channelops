'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';

const RichEditor = dynamic(() => import('../../../components/blog/RichEditor'), { ssr: false });

const BORDER = '#E0DDD7';
const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const ACCENT = 'var(--color-brand)';
const BG = '#F7F6F3';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

function getToken() {
  return typeof window !== 'undefined' ? (localStorage.getItem('admin_token') ?? '') : '';
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function readTime(html: string) {
  const words = html
    .replace(/<[^>]*>/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

interface PostFormProps {
  initialData?: {
    id: string;
    title: string;
    slug: string;
    excerpt: string;
    contentHtml: string;
    authorName: string;
    featuredImageUrl: string;
    tags: string[];
    readTimeMinutes: number;
    status: 'draft' | 'published';
    featured: boolean;
  };
}

export default function PostForm({ initialData }: PostFormProps) {
  const router = useRouter();
  const isEdit = !!initialData?.id;

  const [title, setTitle] = useState(initialData?.title ?? '');
  const [slug, setSlug] = useState(initialData?.slug ?? '');
  const [excerpt, setExcerpt] = useState(initialData?.excerpt ?? '');
  const [contentHtml, setContentHtml] = useState(initialData?.contentHtml ?? '');
  const [authorName, setAuthorName] = useState(initialData?.authorName ?? 'Sako Team');
  const [featuredImageUrl, setFeaturedImageUrl] = useState(initialData?.featuredImageUrl ?? '');
  const [tagsRaw, setTagsRaw] = useState(initialData?.tags.join(', ') ?? '');
  const [featured, setFeatured] = useState(initialData?.featured ?? false);
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  // Auto-generate slug from title
  useEffect(() => {
    if (!slugTouched && title) setSlug(slugify(title));
  }, [title, slugTouched]);

  // Auto-calculate read time
  const estimatedReadTime = readTime(contentHtml);

  async function save(publish?: boolean) {
    setError('');
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const body = {
      title: title.trim(),
      slug: slug.trim(),
      excerpt: excerpt.trim() || undefined,
      contentHtml,
      authorName: authorName.trim(),
      featuredImageUrl: featuredImageUrl.trim() || undefined,
      tags,
      readTimeMinutes: estimatedReadTime,
      featured,
    };

    if (!body.title) {
      setError('Title is required');
      return;
    }
    if (!body.slug) {
      setError('Slug is required');
      return;
    }
    if (!/^[a-z0-9-]+$/.test(body.slug)) {
      setError('Slug must be lowercase letters, numbers, and hyphens only');
      return;
    }

    setSaving(true);
    if (publish) setPublishing(true);

    try {
      const url = isEdit ? `${API_URL}/api/blog/admin/posts/${initialData.id}` : `${API_URL}/api/blog/admin/posts`;

      const r = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': getToken() },
        body: JSON.stringify(body),
      });
      const data = (await r.json()) as { post?: { id: string }; error?: string };
      if (!r.ok) {
        setError(data.error ?? 'Save failed');
        setSaving(false);
        setPublishing(false);
        return;
      }

      const postId = initialData?.id ?? data.post?.id;

      if (publish && postId) {
        const pr = await fetch(`${API_URL}/api/blog/admin/posts/${postId}/publish`, {
          method: 'POST',
          headers: { 'x-admin-token': getToken() },
        });
        if (!pr.ok) {
          setError('Saved but failed to publish');
          setSaving(false);
          setPublishing(false);
          return;
        }
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      if (!isEdit && data.post?.id) {
        router.push(`/admin/blog/${data.post.id}`);
      }
    } catch {
      setError('Network error');
    }

    setSaving(false);
    setPublishing(false);
  }

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 12px',
    border: `1px solid ${BORDER}`,
    borderRadius: 6,
    fontSize: 14,
    color: INK,
    background: '#fff',
    boxSizing: 'border-box',
    fontFamily: 'Inter, system-ui, sans-serif',
  };
  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 12,
    fontWeight: 600,
    letterSpacing: '0.05em',
    textTransform: 'uppercase',
    color: SUB,
    marginBottom: 6,
  };
  const sectionStyle: React.CSSProperties = {
    background: '#fff',
    border: `1px solid ${BORDER}`,
    borderRadius: 10,
    padding: 24,
    marginBottom: 16,
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 20, alignItems: 'start' }}>
      {/* Main content */}
      <div>
        {/* Title */}
        <div style={sectionStyle}>
          <label style={labelStyle}>Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Your post title"
            style={{
              ...inputStyle,
              fontSize: 20,
              fontWeight: 600,
              fontFamily: 'var(--font-sora), system-ui, sans-serif',
            }}
          />
        </div>

        {/* Editor */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ ...labelStyle, marginBottom: 10 }}>Content</label>
          <RichEditor
            value={contentHtml}
            onChange={setContentHtml}
            placeholder="Start writing your post…"
            minHeight={500}
          />
        </div>

        {/* Excerpt */}
        <div style={sectionStyle}>
          <label style={labelStyle}>
            Excerpt{' '}
            <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>
              (optional — shown in listing)
            </span>
          </label>
          <textarea
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            placeholder="A short summary of this post…"
            rows={3}
            maxLength={500}
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
          />
          <p style={{ fontSize: 11, color: SUB, margin: '4px 0 0', textAlign: 'right' }}>{excerpt.length}/500</p>
        </div>
      </div>

      {/* Sidebar */}
      <div>
        {/* Actions */}
        <div style={{ ...sectionStyle, marginBottom: 16 }}>
          {error && (
            <div
              style={{
                padding: '10px 12px',
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                borderRadius: 6,
                fontSize: 13,
                color: '#DC2626',
                marginBottom: 14,
              }}
            >
              {error}
            </div>
          )}
          {saved && (
            <div
              style={{
                padding: '10px 12px',
                background: '#DCFCE7',
                border: '1px solid #BBF7D0',
                borderRadius: 6,
                fontSize: 13,
                color: '#15803D',
                marginBottom: 14,
              }}
            >
              Saved ✓
            </div>
          )}
          <button
            onClick={() => void save()}
            disabled={saving}
            style={{
              width: '100%',
              padding: '11px',
              background: '#fff',
              color: INK,
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              fontSize: 14,
              fontWeight: 600,
              cursor: saving ? 'wait' : 'pointer',
              marginBottom: 8,
            }}
          >
            {saving && !publishing ? 'Saving…' : 'Save draft'}
          </button>
          <button
            onClick={() => void save(true)}
            disabled={saving}
            style={{
              width: '100%',
              padding: '11px',
              background: ACCENT,
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: 600,
              cursor: saving ? 'wait' : 'pointer',
            }}
          >
            {publishing ? 'Publishing…' : isEdit ? 'Save & publish' : 'Publish →'}
          </button>
          <p style={{ fontSize: 11, color: SUB, margin: '10px 0 0', textAlign: 'center' }}>
            ~{estimatedReadTime} min read
          </p>
        </div>

        {/* Slug */}
        <div style={sectionStyle}>
          <label style={labelStyle}>URL slug</label>
          <input
            type="text"
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setSlugTouched(true);
            }}
            placeholder="my-post-title"
            style={inputStyle}
          />
          <p style={{ fontSize: 11, color: SUB, margin: '6px 0 0' }}>/blog/{slug || 'slug'}</p>
        </div>

        {/* Author */}
        <div style={sectionStyle}>
          <label style={labelStyle}>Author</label>
          <input type="text" value={authorName} onChange={(e) => setAuthorName(e.target.value)} style={inputStyle} />
        </div>

        {/* Tags */}
        <div style={sectionStyle}>
          <label style={labelStyle}>
            Tags <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(comma-separated)</span>
          </label>
          <input
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="product, announcement"
            style={inputStyle}
          />
          {tagsRaw.trim() && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
              {tagsRaw
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean)
                .map((tag) => (
                  <span
                    key={tag}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: ACCENT,
                      background: 'var(--color-brand-light)',
                      padding: '2px 8px',
                      borderRadius: 4,
                    }}
                  >
                    {tag}
                  </span>
                ))}
            </div>
          )}
        </div>

        {/* Featured */}
        <div
          style={{ ...sectionStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
        >
          <div>
            <p
              style={{
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: SUB,
                margin: '0 0 2px',
              }}
            >
              Featured post
            </p>
            <p style={{ fontSize: 11, color: SUB, margin: 0 }}>Pinned to the top of the blog listing</p>
          </div>
          <button
            type="button"
            onClick={() => setFeatured((v) => !v)}
            style={{
              width: 40,
              height: 24,
              borderRadius: 12,
              border: 'none',
              cursor: 'pointer',
              flexShrink: 0,
              background: featured ? ACCENT : '#D1CCC4',
              position: 'relative',
              transition: 'background 0.2s',
            }}
            aria-pressed={featured}
          >
            <span
              style={{
                position: 'absolute',
                top: 3,
                left: featured ? 18 : 3,
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: '#fff',
                transition: 'left 0.2s',
                display: 'block',
              }}
            />
          </button>
        </div>

        {/* Featured image */}
        <div style={sectionStyle}>
          <label style={labelStyle}>
            Featured image URL{' '}
            <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
          </label>
          <input
            type="url"
            value={featuredImageUrl}
            onChange={(e) => setFeaturedImageUrl(e.target.value)}
            placeholder="https://…"
            style={inputStyle}
          />
          {featuredImageUrl && (
            <div style={{ marginTop: 10, borderRadius: 6, overflow: 'hidden', border: `1px solid ${BORDER}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={featuredImageUrl}
                alt=""
                style={{ width: '100%', display: 'block', maxHeight: 140, objectFit: 'cover' }}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
          )}
        </div>

        {/* Back */}
        <a
          href="/admin/blog"
          style={{
            display: 'block',
            textAlign: 'center',
            fontSize: 13,
            color: SUB,
            textDecoration: 'none',
            marginTop: 8,
          }}
        >
          ← Back to all posts
        </a>
      </div>
    </div>
  );
}
