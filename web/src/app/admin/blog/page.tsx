'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';

const BORDER = '#E0DDD7';
const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const ACCENT = 'var(--color-brand)';
const SUCCESS = '#16A34A';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  authorName: string;
  status: 'draft' | 'published';
  tags: string[];
  readTimeMinutes: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function getToken() {
  return typeof window !== 'undefined' ? (localStorage.getItem('admin_token') ?? '') : '';
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function AdminBlogListPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API_URL}/api/blog/admin/posts`, {
        headers: { 'x-admin-token': getToken() },
      });
      const data = (await r.json()) as { posts: Post[] };
      setPosts(data.posts ?? []);
    } catch {
      setError('Failed to load posts');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void fetchPosts();
  }, [fetchPosts]);

  async function togglePublish(post: Post) {
    setActionLoading(post.id);
    const action = post.status === 'published' ? 'unpublish' : 'publish';
    try {
      await fetch(`${API_URL}/api/blog/admin/posts/${post.id}/${action}`, {
        method: 'POST',
        headers: { 'x-admin-token': getToken() },
      });
      await fetchPosts();
    } catch {
      setError('Action failed');
    }
    setActionLoading(null);
  }

  async function deletePost(post: Post) {
    if (!confirm(`Delete "${post.title}"? This cannot be undone.`)) return;
    setActionLoading(post.id);
    try {
      await fetch(`${API_URL}/api/blog/admin/posts/${post.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': getToken() },
      });
      await fetchPosts();
    } catch {
      setError('Delete failed');
    }
    setActionLoading(null);
  }

  if (loading) {
    return <p style={{ color: SUB, fontSize: 14, textAlign: 'center', padding: '60px 0' }}>Loading posts…</p>;
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: INK, margin: 0 }}>Blog posts</h1>
          <p style={{ fontSize: 14, color: SUB, margin: '4px 0 0' }}>
            {posts.length} {posts.length === 1 ? 'post' : 'posts'} total
          </p>
        </div>
        <Link
          href="/admin/blog/new"
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: '#fff',
            background: ACCENT,
            padding: '10px 20px',
            borderRadius: 6,
            textDecoration: 'none',
          }}
        >
          + New post
        </Link>
      </div>

      {error && (
        <div
          style={{
            padding: '12px 16px',
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: 8,
            marginBottom: 16,
            fontSize: 14,
            color: '#DC2626',
          }}
        >
          {error}
        </div>
      )}

      {posts.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '80px 24px',
            border: `1px dashed ${BORDER}`,
            borderRadius: 12,
          }}
        >
          <p style={{ fontSize: 16, color: SUB, margin: '0 0 20px' }}>No posts yet</p>
          <Link
            href="/admin/blog/new"
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: '#fff',
              background: ACCENT,
              padding: '10px 20px',
              borderRadius: 6,
              textDecoration: 'none',
            }}
          >
            Write your first post →
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {/* Header */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 100px 100px 140px 180px',
              gap: 16,
              padding: '10px 16px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: SUB,
            }}
          >
            <span>Title</span>
            <span>Status</span>
            <span>Read time</span>
            <span>Published</span>
            <span style={{ textAlign: 'right' }}>Actions</span>
          </div>

          {posts.map((post) => (
            <div
              key={post.id}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 100px 100px 140px 180px',
                gap: 16,
                padding: '14px 16px',
                background: '#fff',
                border: `1px solid ${BORDER}`,
                borderRadius: 8,
                alignItems: 'center',
              }}
            >
              <div>
                <p style={{ fontSize: 14, fontWeight: 600, color: INK, margin: '0 0 3px' }}>{post.title}</p>
                <p style={{ fontSize: 12, color: SUB, margin: 0 }}>/{post.slug}</p>
              </div>

              <span
                style={{
                  display: 'inline-block',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                  padding: '3px 10px',
                  borderRadius: 20,
                  background: post.status === 'published' ? '#DCFCE7' : '#F0EEE9',
                  color: post.status === 'published' ? SUCCESS : SUB,
                }}
              >
                {post.status}
              </span>

              <span style={{ fontSize: 13, color: MED }}>{post.readTimeMinutes} min</span>

              <span style={{ fontSize: 13, color: SUB }}>{post.publishedAt ? formatDate(post.publishedAt) : '—'}</span>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <Link
                  href={`/admin/blog/${post.id}`}
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: MED,
                    textDecoration: 'none',
                    padding: '6px 12px',
                    border: `1px solid ${BORDER}`,
                    borderRadius: 5,
                    background: '#fff',
                  }}
                >
                  Edit
                </Link>
                <button
                  onClick={() => void togglePublish(post)}
                  disabled={actionLoading === post.id}
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: post.status === 'published' ? SUB : SUCCESS,
                    padding: '6px 12px',
                    border: `1px solid ${BORDER}`,
                    borderRadius: 5,
                    background: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  {post.status === 'published' ? 'Unpublish' : 'Publish'}
                </button>
                <button
                  onClick={() => void deletePost(post)}
                  disabled={actionLoading === post.id}
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color: '#DC2626',
                    padding: '6px 12px',
                    border: '1px solid #FECACA',
                    borderRadius: 5,
                    background: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
