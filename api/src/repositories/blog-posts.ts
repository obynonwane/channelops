import { eq, desc, and, count, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blogPosts, type NewBlogPost } from '../db/index.js';

export async function listPublishedPosts(limit: number, offset: number, tag?: string) {
  const db = getDb();
  const baseWhere = tag
    ? and(eq(blogPosts.status, 'published'), sql`${tag} = ANY(${blogPosts.tags})`)
    : eq(blogPosts.status, 'published');
  const rows = await db
    .select()
    .from(blogPosts)
    .where(baseWhere)
    .orderBy(desc(blogPosts.featured), desc(blogPosts.publishedAt))
    .limit(limit)
    .offset(offset);
  const countRows = await db
    .select({ value: count() })
    .from(blogPosts)
    .where(baseWhere);
  return { posts: rows, total: Number(countRows[0]?.value ?? 0) };
}

export async function getPostBySlug(slug: string) {
  const db = getDb();
  return db.query.blogPosts.findFirst({
    where: and(eq(blogPosts.slug, slug), eq(blogPosts.status, 'published')),
  });
}

export async function listAllPosts(limit: number, offset: number) {
  const db = getDb();
  const rows = await db
    .select()
    .from(blogPosts)
    .orderBy(desc(blogPosts.createdAt))
    .limit(limit)
    .offset(offset);
  const countRows = await db.select({ value: count() }).from(blogPosts);
  return { posts: rows, total: Number(countRows[0]?.value ?? 0) };
}

export async function getPostById(id: string) {
  const db = getDb();
  return db.query.blogPosts.findFirst({ where: eq(blogPosts.id, id) });
}

export async function createPost(data: NewBlogPost) {
  const db = getDb();
  const [row] = await db.insert(blogPosts).values(data).returning();
  return row;
}

export async function updatePost(id: string, data: Partial<NewBlogPost>) {
  const db = getDb();
  const [row] = await db
    .update(blogPosts)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(blogPosts.id, id))
    .returning();
  return row;
}

export async function deletePost(id: string) {
  const db = getDb();
  await db.delete(blogPosts).where(eq(blogPosts.id, id));
}
