import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ── Shared mocks ─────────────────────────────────────────────────────────────

const mockPost = {
  id: 'post-001',
  title: 'Hello World',
  slug: 'hello-world',
  excerpt: 'An intro post',
  contentHtml: '<p>Hello</p>',
  authorName: 'ChannelOps Team',
  status: 'published',
  featured: false,
  featuredImageUrl: null,
  tags: ['product'],
  readTimeMinutes: 2,
  publishedAt: new Date('2026-11-01'),
  createdAt: new Date('2026-11-01'),
  updatedAt: new Date('2026-11-01'),
};

const mockDraftPost = { ...mockPost, id: 'post-002', slug: 'draft-post', status: 'draft', tags: [], publishedAt: null };

vi.mock('../routes/admin.js', () => ({
  verifyAdminSession: async (t: string) => (t === 'valid-admin-token' ? { role: 'admin' } : null),
}));

vi.mock('../repositories/blog-posts.js', () => ({
  listPublishedPosts: vi.fn(),
  getPostBySlug: vi.fn(),
  listAllPosts: vi.fn(),
  getPostById: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  deletePost: vi.fn(),
}));

// ── App factory ──────────────────────────────────────────────────────────────

async function buildApp() {
  const { blogRoute } = await import('../routes/blog.js');
  const app = new Hono();
  app.route('/api/blog', blogRoute);
  return app;
}

function adminHeaders() {
  return { 'x-admin-token': 'valid-admin-token', 'Content-Type': 'application/json' };
}

function noTokenHeaders() {
  return { 'Content-Type': 'application/json' };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/blog', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns published posts (200)', async () => {
    const { listPublishedPosts } = await import('../repositories/blog-posts.js');
    vi.mocked(listPublishedPosts).mockResolvedValue({ posts: [mockPost], total: 1 });
    const app = await buildApp();
    const res = await app.request('/api/blog');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { posts: unknown[]; total: number };
    expect(body.posts).toHaveLength(1);
    expect(body.total).toBe(1);
  });

  it('respects limit/offset query params', async () => {
    const { listPublishedPosts } = await import('../repositories/blog-posts.js');
    vi.mocked(listPublishedPosts).mockResolvedValue({ posts: [], total: 0 });
    const app = await buildApp();
    await app.request('/api/blog?limit=5&offset=10');
    expect(listPublishedPosts).toHaveBeenCalledWith(5, 10, undefined);
  });

  it('passes tag query param to repository', async () => {
    const { listPublishedPosts } = await import('../repositories/blog-posts.js');
    vi.mocked(listPublishedPosts).mockResolvedValue({ posts: [mockPost], total: 1 });
    const app = await buildApp();
    const res = await app.request('/api/blog?tag=product');
    expect(res.status).toBe(200);
    expect(listPublishedPosts).toHaveBeenCalledWith(expect.any(Number), 0, 'product');
  });
});

describe('GET /api/blog/:slug', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns post when found (200)', async () => {
    const { getPostBySlug } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostBySlug).mockResolvedValue(mockPost);
    const app = await buildApp();
    const res = await app.request('/api/blog/hello-world');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { post: typeof mockPost };
    expect(body.post.slug).toBe('hello-world');
  });

  it('returns 404 when not found', async () => {
    const { getPostBySlug } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostBySlug).mockResolvedValue(undefined);
    const app = await buildApp();
    const res = await app.request('/api/blog/does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('GET /api/blog/admin/posts', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts');
    expect(res.status).toBe(401);
  });

  it('returns 401 for invalid admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts', {
      headers: { 'x-admin-token': 'wrong' },
    });
    expect(res.status).toBe(401);
  });

  it('returns all posts for valid admin token (200)', async () => {
    const { listAllPosts } = await import('../repositories/blog-posts.js');
    vi.mocked(listAllPosts).mockResolvedValue({ posts: [mockPost, mockDraftPost], total: 2 });
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts', { headers: adminHeaders() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { posts: unknown[]; total: number };
    expect(body.posts).toHaveLength(2);
  });
});

describe('POST /api/blog/admin/posts', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a post (201)', async () => {
    const { createPost } = await import('../repositories/blog-posts.js');
    vi.mocked(createPost).mockResolvedValue(mockPost);
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ title: 'Hello World', slug: 'hello-world', contentHtml: '<p>Hello</p>' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { post: typeof mockPost };
    expect(body.post.slug).toBe('hello-world');
  });

  it('returns 400 for invalid slug (uppercase / special chars)', async () => {
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ title: 'Bad Slug', slug: 'Bad Slug!', contentHtml: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts', {
      method: 'POST',
      headers: noTokenHeaders(),
      body: JSON.stringify({ title: 'Test', slug: 'test', contentHtml: '' }),
    });
    expect(res.status).toBe(401);
  });
});

describe('PUT /api/blog/admin/posts/:id', () => {
  beforeEach(() => vi.clearAllMocks());

  it('updates a post (200)', async () => {
    const { getPostById, updatePost } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(mockPost);
    vi.mocked(updatePost).mockResolvedValue({ ...mockPost, title: 'Updated' });
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/post-001', {
      method: 'PUT',
      headers: adminHeaders(),
      body: JSON.stringify({ title: 'Updated' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { post: typeof mockPost };
    expect(body.post.title).toBe('Updated');
  });

  it('returns 404 when post not found', async () => {
    const { getPostById } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(undefined);
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/not-exist', {
      method: 'PUT',
      headers: adminHeaders(),
      body: JSON.stringify({ title: 'x' }),
    });
    expect(res.status).toBe(404);
  });

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/post-001', {
      method: 'PUT',
      headers: noTokenHeaders(),
      body: JSON.stringify({ title: 'x' }),
    });
    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/blog/admin/posts/:id', () => {
  beforeEach(() => vi.clearAllMocks());

  it('deletes a post (200)', async () => {
    const { getPostById, deletePost } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(mockPost);
    vi.mocked(deletePost).mockResolvedValue(undefined);
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/post-001', {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 404 when post not found', async () => {
    const { getPostById } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(undefined);
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/not-exist', {
      method: 'DELETE',
      headers: adminHeaders(),
    });
    expect(res.status).toBe(404);
  });

  it('returns 401 without admin token', async () => {
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/post-001', {
      method: 'DELETE',
      headers: noTokenHeaders(),
    });
    expect(res.status).toBe(401);
  });
});

describe('POST /api/blog/admin/posts/:id/publish', () => {
  beforeEach(() => vi.clearAllMocks());

  it('publishes a post (200)', async () => {
    const { getPostById, updatePost } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(mockDraftPost);
    vi.mocked(updatePost).mockResolvedValue({ ...mockDraftPost, status: 'published', publishedAt: new Date() });
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/post-002/publish', {
      method: 'POST',
      headers: adminHeaders(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { post: { status: string } };
    expect(body.post.status).toBe('published');
  });

  it('returns 404 when post not found', async () => {
    const { getPostById } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(undefined);
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/no-post/publish', {
      method: 'POST',
      headers: adminHeaders(),
    });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/blog/admin/posts/:id/unpublish', () => {
  beforeEach(() => vi.clearAllMocks());

  it('unpublishes a post (200)', async () => {
    const { getPostById, updatePost } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(mockPost);
    vi.mocked(updatePost).mockResolvedValue({ ...mockPost, status: 'draft' });
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/post-001/unpublish', {
      method: 'POST',
      headers: adminHeaders(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { post: { status: string } };
    expect(body.post.status).toBe('draft');
  });

  it('returns 404 when post not found', async () => {
    const { getPostById } = await import('../repositories/blog-posts.js');
    vi.mocked(getPostById).mockResolvedValue(undefined);
    const app = await buildApp();
    const res = await app.request('/api/blog/admin/posts/no-post/unpublish', {
      method: 'POST',
      headers: adminHeaders(),
    });
    expect(res.status).toBe(404);
  });
});
