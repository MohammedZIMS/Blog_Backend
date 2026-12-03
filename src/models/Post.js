import mongoose, { Schema } from 'mongoose';
import { CATEGORIES, POST_STATUS } from '../utils/constants.js';
import { generateUniqueSlug } from '../utils/slugify.js';
import { stripHtml, stripMarkdown } from '../utils/sanitize.js';
import { imageSchema } from './schemas/image.schema.js';

const WORDS_PER_MINUTE = 200;

const postSchema = new Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: 5,
      maxlength: 150,
    },
    slug: {
      type: String,
      unique: true,
      lowercase: true,
      trim: true,
    },
    excerpt: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    content: {
      type: String,
      required: [true, 'Content is required'],
    },
    coverImage: {
      type: imageSchema,
      default: () => ({}),
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    category: {
      type: String,
      enum: { values: CATEGORIES, message: 'Invalid category' },
      required: [true, 'Category is required'],
    },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 30 }],
      validate: {
        validator: (tags) => tags.length <= 10,
        message: 'A post can have at most 10 tags',
      },
      default: [],
    },
    status: {
      type: String,
      enum: Object.values(POST_STATUS),
      default: POST_STATUS.DRAFT,
    },
    publishedAt: { type: Date, default: null },
    viewCount: { type: Number, default: 0, min: 0 },
    readingTime: { type: Number, default: 1, min: 1 }, // minutes
  },
  {
    timestamps: true, // createdAt / updatedAt
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

// ─── Indexes ──────────────────────────────────────────────
postSchema.index({ status: 1, publishedAt: -1 }); // public feed / latest
postSchema.index({ author: 1, createdAt: -1 }); // "my posts"
postSchema.index({ category: 1, status: 1, publishedAt: -1 }); // category filter
postSchema.index({ tags: 1 }); // tag filter
postSchema.index({ status: 1, viewCount: -1 }); // trending / popular
// Search uses case-insensitive partial matching (regex) on title, excerpt,
// content, tags and author name, so no text index is needed at MVP scale.

// ─── Hooks ────────────────────────────────────────────────
postSchema.pre('validate', async function ensureSlug() {
  if (this.title && (this.isNew || this.isModified('title') || !this.slug)) {
    this.slug = await generateUniqueSlug(this.constructor, this.title, this._id);
  }
});

postSchema.pre('save', function deriveFields() {
  if (this.isModified('content')) {
    const plain = stripHtml(stripMarkdown(this.content));
    const words = plain.split(/\s+/).filter(Boolean).length;
    this.readingTime = Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
    if (!this.excerpt) {
      this.excerpt = plain.length > 160 ? `${plain.slice(0, 157).trimEnd()}...` : plain;
    }
  }

  if (this.status === POST_STATUS.PUBLISHED && !this.publishedAt) {
    this.publishedAt = new Date();
  }
  if (this.status === POST_STATUS.DRAFT) {
    this.publishedAt = null; // unpublished posts leave the public feed
  }
});

export const Post = mongoose.models.Post || mongoose.model('Post', postSchema);
