import mongoose from 'mongoose';
import { Comment } from '../models/Comment.js';
import { Post } from '../models/Post.js';
import { User } from '../models/User.js';
import { isOwnerOrAdmin } from '../middleware/ownership.js';
import { ApiError } from '../utils/ApiError.js';
import { POST_STATUS } from '../utils/constants.js';
import { buildMeta, toSkip } from '../utils/pagination.js';
import { escapeRegex } from '../utils/sanitize.js';
import { deleteImage, uploadImageBuffer, userFolder, withUploadCleanup } from './upload.service.js';

export const AUTHOR_FIELDS = 'name avatar bio';
const LIST_FIELDS = '-content';
const COVER_TRANSFORM = [{ width: 1600, height: 900, crop: 'limit', quality: 'auto' }];
const TRENDING_WINDOW_DAYS = 30;

const SORTS = {
  latest: { publishedAt: -1, _id: -1 },
  oldest: { publishedAt: 1, _id: 1 },
  popular: { viewCount: -1, publishedAt: -1 },
};

/** Adds `commentCount` to a list of lean post objects with one aggregate query. */
async function attachCommentCounts(posts) {
  if (!posts.length) return posts;
  const counts = await Comment.aggregate([
    { $match: { post: { $in: posts.map((p) => p._id) } } },
    { $group: { _id: '$post', count: { $sum: 1 } } },
  ]);
  const byPost = new Map(counts.map((c) => [c._id.toString(), c.count]));
  return posts.map((p) => ({ ...p, commentCount: byPost.get(p._id.toString()) || 0 }));
}

async function uploadCover(user, file) {
  if (!file) return null;
  return uploadImageBuffer(file.buffer, { folder: userFolder(user._id, 'covers'), transformation: COVER_TRANSFORM });
}

// ─── Public queries ───────────────────────────────────────

/** Public feed + search + filters (published posts only). */
export async function listPublishedPosts({ page, limit, q, category, tag, author, sort }) {
  const filter = { status: POST_STATUS.PUBLISHED };
  if (category) filter.category = category;
  if (tag) filter.tags = tag;
  if (author) filter.author = author;

  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const matchingAuthors = await User.find({ name: rx }).select('_id').limit(50).lean();
    filter.$or = [
      { title: rx },
      { excerpt: rx },
      { content: rx },
      { tags: rx },
      ...(matchingAuthors.length ? [{ author: { $in: matchingAuthors.map((u) => u._id) } }] : []),
    ];
  }

  const [posts, total] = await Promise.all([
    Post.find(filter)
      .sort(SORTS[sort] || SORTS.latest)
      .skip(toSkip({ page, limit }))
      .limit(limit)
      .select(LIST_FIELDS)
      .populate('author', AUTHOR_FIELDS)
      .lean(),
    Post.countDocuments(filter),
  ]);

  return { posts: await attachCommentCounts(posts), meta: buildMeta({ page, limit, total }) };
}

/** Most-viewed posts of the last 30 days, topped up with all-time popular posts. */
export async function getTrendingPosts(limit) {
  const since = new Date(Date.now() - TRENDING_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const base = () => Post.find().select(LIST_FIELDS).populate('author', AUTHOR_FIELDS).lean();

  let posts = await base()
    .where({ status: POST_STATUS.PUBLISHED, publishedAt: { $gte: since } })
    .sort({ viewCount: -1, publishedAt: -1 })
    .limit(limit);

  if (posts.length < limit) {
    const extra = await base()
      .where({ status: POST_STATUS.PUBLISHED, _id: { $nin: posts.map((p) => p._id) } })
      .sort({ viewCount: -1, publishedAt: -1 })
      .limit(limit - posts.length);
    posts = posts.concat(extra);
  }

  return attachCommentCounts(posts);
}

/** Most used tags across published posts (recommended topics). */
export async function getPopularTags(limit = 15) {
  const rows = await Post.aggregate([
    { $match: { status: POST_STATUS.PUBLISHED } },
    { $unwind: '$tags' },
    { $group: { _id: '$tags', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: limit },
  ]);
  return rows.map((r) => ({ tag: r._id, count: r.count }));
}

/** Authors with the most published posts (who-to-follow). */
export async function getTopAuthors(limit = 5, excludeUserId) {
  const match = { status: POST_STATUS.PUBLISHED };
  if (excludeUserId) match.author = { $ne: new mongoose.Types.ObjectId(excludeUserId) };

  const rows = await Post.aggregate([
    { $match: match },
    { $group: { _id: '$author', postCount: { $sum: 1 }, totalViews: { $sum: '$viewCount' } } },
    { $sort: { postCount: -1, totalViews: -1 } },
    { $limit: limit },
  ]);

  const users = await User.find({ _id: { $in: rows.map((r) => r._id) } }).select(AUTHOR_FIELDS).lean();
  const byId = new Map(users.map((u) => [u._id.toString(), u]));

  return rows
    .filter((r) => byId.has(r._id.toString()))
    .map((r) => ({ ...byId.get(r._id.toString()), postCount: r.postCount, totalViews: r.totalViews }));
}

/** Published-post count and total views for a public author profile. */
export async function getPublicAuthorStats(userId) {
  const authorId = new mongoose.Types.ObjectId(userId);
  const [posts, [agg]] = await Promise.all([
    Post.countDocuments({ author: authorId, status: POST_STATUS.PUBLISHED }),
    Post.aggregate([
      { $match: { author: authorId, status: POST_STATUS.PUBLISHED } },
      { $group: { _id: null, views: { $sum: '$viewCount' } } },
    ]),
  ]);
  return { posts, views: agg?.views || 0 };
}

/**
 * Single post by slug. Drafts are visible only to their author or an admin
 * (others get 404 so drafts are not revealed). Views are counted for
 * published posts when the viewer is not the author.
 */
export async function getPostBySlug(slug, viewer) {
  const post = await Post.findOne({ slug }).populate('author', AUTHOR_FIELDS).lean();
  if (!post) throw ApiError.notFound('Post not found');

  const isAuthor = viewer && post.author?._id.toString() === viewer._id.toString();

  if (post.status !== POST_STATUS.PUBLISHED && !isOwnerOrAdmin(viewer, post.author?._id)) {
    throw ApiError.notFound('Post not found');
  }

  if (post.status === POST_STATUS.PUBLISHED && !isAuthor) {
    await Post.updateOne({ _id: post._id }, { $inc: { viewCount: 1 } });
    post.viewCount += 1;
  }

  post.commentCount = await Comment.countDocuments({ post: post._id });
  return post;
}

// ─── Author queries ───────────────────────────────────────

export async function listMyPosts(user, { page, limit, status, q }) {
  const filter = { author: user._id };
  if (status !== 'all') filter.status = status;
  if (q) filter.title = new RegExp(escapeRegex(q), 'i');

  const [posts, total] = await Promise.all([
    Post.find(filter).sort({ updatedAt: -1 }).skip(toSkip({ page, limit })).limit(limit).select(LIST_FIELDS).lean(),
    Post.countDocuments(filter),
  ]);

  return { posts: await attachCommentCounts(posts), meta: buildMeta({ page, limit, total }) };
}

export async function getAuthorStats(userId) {
  const authorId = new mongoose.Types.ObjectId(userId);
  const posts = await Post.find({ author: authorId }).select('status viewCount').lean();

  const published = posts.filter((p) => p.status === POST_STATUS.PUBLISHED).length;
  const views = posts.reduce((sum, p) => sum + (p.viewCount || 0), 0);
  const comments = posts.length ? await Comment.countDocuments({ post: { $in: posts.map((p) => p._id) } }) : 0;

  return { total: posts.length, published, drafts: posts.length - published, views, comments };
}

// ─── Mutations ────────────────────────────────────────────

export async function createPost(user, data, file) {
  const uploaded = await uploadCover(user, file);

  return withUploadCleanup(uploaded, async () => {
    const post = await Post.create({
      ...data,
      author: user._id,
      ...(uploaded && { coverImage: { url: uploaded.url, publicId: uploaded.publicId } }),
    });
    await post.populate('author', AUTHOR_FIELDS);
    return post;
  });
}

/**
 * Updates a post. Cover image flow:
 *  - new file      → upload, save, then delete the old image
 *  - removeCover   → clear on the post, then delete the old image
 *  - save failure  → the new upload is deleted (no orphans)
 */
export async function updatePost(post, { removeCoverImage, ...data }, file, user) {
  const previousPublicId = post.coverImage?.publicId;
  const uploaded = await uploadCover(user, file);
  const removing = Boolean(removeCoverImage) && !uploaded;

  await withUploadCleanup(uploaded, async () => {
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined) post.set(key, value);
    });
    if (uploaded) post.coverImage = { url: uploaded.url, publicId: uploaded.publicId };
    else if (removing) post.coverImage = { url: '', publicId: '' };
    await post.save();
  });

  if ((uploaded || removing) && previousPublicId) await deleteImage(previousPublicId);

  await post.populate('author', AUTHOR_FIELDS);
  return post;
}

/** Deletes a post, its comments and its cover image. */
export async function deletePost(post) {
  const coverId = post.coverImage?.publicId;
  await Comment.deleteMany({ post: post._id });
  await post.deleteOne();
  if (coverId) await deleteImage(coverId);
}
