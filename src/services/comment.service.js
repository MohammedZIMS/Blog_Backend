import { Comment } from '../models/Comment.js';
import { Post } from '../models/Post.js';
import { ApiError } from '../utils/ApiError.js';
import { POST_STATUS, ROLES } from '../utils/constants.js';
import { buildMeta, toSkip } from '../utils/pagination.js';

const COMMENT_AUTHOR_FIELDS = 'name avatar';

async function findPublishedPost(postId) {
  const post = await Post.findById(postId).select('author status').lean();
  if (!post || post.status !== POST_STATUS.PUBLISHED) throw ApiError.notFound('Post not found');
  return post;
}

/**
 * Top-level comments (newest first, paginated), each with its replies
 * (oldest first). Replies are one level deep.
 */
export async function listComments(postId, { page, limit }) {
  await findPublishedPost(postId);

  const rootFilter = { post: postId, parentComment: null };
  const [roots, totalRoots, totalComments] = await Promise.all([
    Comment.find(rootFilter)
      .sort({ createdAt: -1 })
      .skip(toSkip({ page, limit }))
      .limit(limit)
      .populate('author', COMMENT_AUTHOR_FIELDS)
      .lean(),
    Comment.countDocuments(rootFilter),
    Comment.countDocuments({ post: postId }),
  ]);

  const replies = roots.length
    ? await Comment.find({ parentComment: { $in: roots.map((c) => c._id) } })
        .sort({ createdAt: 1 })
        .populate('author', COMMENT_AUTHOR_FIELDS)
        .lean()
    : [];

  const byParent = replies.reduce((acc, reply) => {
    const key = reply.parentComment.toString();
    (acc[key] ||= []).push(reply);
    return acc;
  }, {});

  return {
    comments: roots.map((c) => ({ ...c, replies: byParent[c._id.toString()] || [] })),
    meta: { ...buildMeta({ page, limit, total: totalRoots }), totalComments },
  };
}

export async function createComment(user, postId, { content, parentComment }) {
  await findPublishedPost(postId);

  let parentId = null;
  if (parentComment) {
    const parent = await Comment.findById(parentComment).select('post parentComment').lean();
    if (!parent || parent.post.toString() !== postId.toString()) {
      throw ApiError.badRequest('The comment you are replying to does not exist on this post');
    }
    // Keep threads one level deep: replying to a reply attaches to its root.
    parentId = parent.parentComment || parent._id;
  }

  const comment = await Comment.create({ post: postId, author: user._id, content, parentComment: parentId });
  await comment.populate('author', COMMENT_AUTHOR_FIELDS);
  return { ...comment.toJSON(), replies: [] };
}

/** Only the comment author may edit (enforced by route middleware). */
export async function updateComment(comment, content) {
  comment.content = content;
  comment.isEdited = true;
  await comment.save();
  await comment.populate('author', COMMENT_AUTHOR_FIELDS);
  return comment;
}

/**
 * Comment author, the post's author (moderation) or an admin may delete.
 * Deleting a top-level comment also removes its replies.
 */
export async function deleteComment(user, commentId) {
  const comment = await Comment.findById(commentId);
  if (!comment) throw ApiError.notFound('Comment not found');

  const post = await Post.findById(comment.post).select('author').lean();
  const userId = user._id.toString();
  const allowed =
    comment.author.toString() === userId ||
    post?.author.toString() === userId ||
    user.role === ROLES.ADMIN;

  if (!allowed) throw ApiError.forbidden('You can only delete your own comments');

  const { deletedCount } = await Comment.deleteMany({
    $or: [{ _id: comment._id }, { parentComment: comment._id }],
  });
  return { deletedCount, postId: comment.post };
}
