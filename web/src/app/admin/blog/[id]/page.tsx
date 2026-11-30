'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import PostForm from '../PostForm';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  contentHtml: string;
  authorName: string;
  featuredImageUrl: string | null;
  tags: string[];
  readTimeMinutes: number;
  status: 'draft' | 'published';
  featured: boolean;
}

function getToken() {
  return typeof window !== 'undefined' ? (localStorage.getItem('admin_token') ?? '') : '';
}

export default function EditPostPage() {
  const params = useParams<{ id: string }>();
  const [post, setPost] = useState<Post | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!params.id) return;
    fetch(`${API_URL}/api/blog/admin/posts/${params.id}`, {
      headers: { 'x-admin-token': getToken() },
    })
      .then((r) => r.json() as Promise<{ post?: Post; error?: string }>)
      .then((data) => {
        if (data.post) setPost(data.post);
        else setError(data.error ?? 'Post not found');
      })
      .catch(() => setError('Failed to load post'))
      .finally(() => setLoading(false));
  }, [params.id]);

  if (loading)
    return <p style={{ color: '#6B6560', fontSize: 14, padding: '60px 0', textAlign: 'center' }}>Loading…</p>;
  if (error || !post)
    return (
      <p style={{ color: '#DC2626', fontSize: 14, padding: '60px 0', textAlign: 'center' }}>
        {error || 'Post not found'}
      </p>
    );

  return (
    <div>
      <h1
        style={{
          fontSize: 20,
          fontWeight: 700,
          color: '#0F0E0C',
          margin: '0 0 24px',
          fontFamily: 'Inter, system-ui, sans-serif',
        }}
      >
        Edit post
      </h1>
      <PostForm
        initialData={{
          id: post.id,
          title: post.title,
          slug: post.slug,
          excerpt: post.excerpt ?? '',
          contentHtml: post.contentHtml,
          authorName: post.authorName,
          featuredImageUrl: post.featuredImageUrl ?? '',
          tags: post.tags,
          readTimeMinutes: post.readTimeMinutes,
          status: post.status,
          featured: post.featured,
        }}
      />
    </div>
  );
}
