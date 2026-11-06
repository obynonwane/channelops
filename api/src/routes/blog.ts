import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Context } from 'hono';
import { verifyAdminToken } from './admin.js';
import {
  listPublishedPosts,
  getPostBySlug,
  listAllPosts,
  getPostById,
  createPost,
  updatePost,
  deletePost,
} from '../repositories/blog-posts.js';

export const blogRoute = new Hono();

// ── Admin auth helper ─────────────────────────────────────────────────────────

function requireAdmin(c: Context): Response | null {
  const token = c.req.header('x-admin-token');
  const payload = token ? verifyAdminToken(token) : null;
  if (!payload) return c.json({ error: 'Unauthorized' }, 401) as unknown as Response;
  return null;
}

// ── Zod schemas ───────────────────────────────────────────────────────────────

const createSchema = z.object({
  title:            z.string().min(1).max(200),
  slug:             z.string().min(1).max(200).regex(/^[a-z0-9-]+$/, 'slug must be lowercase letters, numbers, and hyphens only'),
  excerpt:          z.string().max(500).optional(),
  contentHtml:      z.string().default(''),
  authorName:       z.string().max(100).optional(),
  featuredImageUrl: z.union([z.string().url(), z.literal('')]).optional(),
  tags:             z.array(z.string()).optional(),
  readTimeMinutes:  z.number().int().min(1).max(120).optional(),
  featured:         z.boolean().optional(),
});

const updateSchema = createSchema.partial();

// ── Public: GET / ─────────────────────────────────────────────────────────────

blogRoute.get('/', async c => {
  const limitRaw  = parseInt(c.req.query('limit')  ?? '12', 10);
  const offsetRaw = parseInt(c.req.query('offset') ?? '0',  10);
  const limit  = Math.min(isNaN(limitRaw)  || limitRaw  < 1  ? 12 : limitRaw,  50);
  const offset = isNaN(offsetRaw) || offsetRaw < 0 ? 0 : offsetRaw;
  const tag = c.req.query('tag') ?? undefined;
  const result = await listPublishedPosts(limit, offset, tag);
  return c.json(result);
});

// ── Public: GET /:slug ────────────────────────────────────────────────────────

blogRoute.get('/:slug', async c => {
  const slug = c.req.param('slug');
  if (slug.startsWith('admin')) {
    // fall through to admin sub-router
    return c.notFound();
  }
  const post = await getPostBySlug(slug);
  if (!post) return c.json({ error: 'Not found' }, 404);
  return c.json({ post });
});

// ── Admin: GET /admin/posts ───────────────────────────────────────────────────

blogRoute.get('/admin/posts', async c => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const limitRaw  = parseInt(c.req.query('limit')  ?? '50', 10);
  const offsetRaw = parseInt(c.req.query('offset') ?? '0',  10);
  const limit  = Math.min(isNaN(limitRaw)  || limitRaw  < 1  ? 50 : limitRaw,  100);
  const offset = isNaN(offsetRaw) || offsetRaw < 0 ? 0 : offsetRaw;
  const result = await listAllPosts(limit, offset);
  return c.json(result);
});

// ── Admin: POST /admin/posts ──────────────────────────────────────────────────

blogRoute.post('/admin/posts', zValidator('json', createSchema), async c => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const body = c.req.valid('json');
  const post = await createPost({
    title:            body.title,
    slug:             body.slug,
    excerpt:          body.excerpt ?? null,
    contentHtml:      body.contentHtml,
    authorName:       body.authorName ?? 'ChannelOps Team',
    featuredImageUrl: body.featuredImageUrl || null,
    tags:             body.tags ?? [],
    readTimeMinutes:  body.readTimeMinutes ?? 3,
    featured:         body.featured ?? false,
  });
  return c.json({ post }, 201);
});

// ── Admin: PUT /admin/posts/:id ───────────────────────────────────────────────

blogRoute.put('/admin/posts/:id', zValidator('json', updateSchema), async c => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const existing = await getPostById(id);
  if (!existing) return c.json({ error: 'Not found' }, 404);
  const body = c.req.valid('json');
  const post = await updatePost(id, {
    ...(body.title            !== undefined ? { title:            body.title }            : {}),
    ...(body.slug             !== undefined ? { slug:             body.slug }             : {}),
    ...(body.excerpt          !== undefined ? { excerpt:          body.excerpt ?? null }  : {}),
    ...(body.contentHtml      !== undefined ? { contentHtml:      body.contentHtml }      : {}),
    ...(body.authorName       !== undefined ? { authorName:       body.authorName }       : {}),
    ...(body.featuredImageUrl !== undefined ? { featuredImageUrl: body.featuredImageUrl || null } : {}),
    ...(body.tags             !== undefined ? { tags:             body.tags }             : {}),
    ...(body.readTimeMinutes  !== undefined ? { readTimeMinutes:  body.readTimeMinutes }  : {}),
    ...(body.featured         !== undefined ? { featured:         body.featured }         : {}),
  });
  return c.json({ post });
});

// ── Admin: DELETE /admin/posts/:id ────────────────────────────────────────────

blogRoute.delete('/admin/posts/:id', async c => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const existing = await getPostById(id);
  if (!existing) return c.json({ error: 'Not found' }, 404);
  await deletePost(id);
  return c.json({ ok: true });
});

// ── Admin: POST /admin/posts/:id/publish ─────────────────────────────────────

blogRoute.post('/admin/posts/:id/publish', async c => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const existing = await getPostById(id);
  if (!existing) return c.json({ error: 'Not found' }, 404);
  const post = await updatePost(id, {
    status:      'published',
    publishedAt: existing.publishedAt ?? new Date(),
  });
  return c.json({ post });
});

// ── Admin: POST /admin/posts/:id/unpublish ───────────────────────────────────

blogRoute.post('/admin/posts/:id/unpublish', async c => {
  const denied = requireAdmin(c);
  if (denied) return denied;
  const id = c.req.param('id');
  const existing = await getPostById(id);
  if (!existing) return c.json({ error: 'Not found' }, 404);
  const post = await updatePost(id, { status: 'draft' });
  return c.json({ post });
});
