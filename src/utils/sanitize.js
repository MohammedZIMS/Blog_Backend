import { z } from 'zod';

/** Removes HTML tags and control characters from plain-text user input. */
export function stripHtml(value = '') {
  return String(value)
    .replace(/<[^>]*>/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Like stripHtml but keeps line breaks — used for multi-line text such as
 * post content and comments. Collapses 3+ blank lines into one blank line.
 */
export function sanitizeMultiline(value = '') {
  return String(value)
    .replace(/\r\n?/g, '\n')
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Escapes a string for safe use inside a RegExp. */
export function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Strips common Markdown markers for clean plain-text excerpts and word counts. */
export function stripMarkdown(value = '') {
  return String(value)
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^(-{3,}|\*{3,}|_{3,})$/gm, '')
    .replace(/(\*\*\*|___|\*\*|__|~~|\*|_)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALLOWED_RICH_TAGS = new Set([
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr',
  'a',
  'div',
  'span',
]);

const BLOCK_ALIGN_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'li']);

/**
 * Sanitizes rich-text HTML using a strict tag & attribute allowlist.
 * Preserves safe formatting (headings, lists, alignment, bold/italic/underline,
 * quotes, code, links) while stripping scripts, event handlers and unsafe URLs.
 */
export function sanitizeRichHtml(value = '') {
  const cleaned = String(value)
    .replace(/\r\n?/g, '\n')
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|form|input|textarea|select|button|noscript|template)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    )
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|form|input|textarea|select|button|noscript|template)[^>]*\/?>/gi,
      '',
    )
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  return cleaned
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g, (full, rawTag, attrs) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_RICH_TAGS.has(tag)) return '';
      if (full.startsWith('</')) return `</${tag}>`;
      if (tag === 'br' || tag === 'hr') return `<${tag}>`;

      const keptAttrs = [];

      if (tag === 'a') {
        const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const rawHref = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
        if (/^(https?:\/\/|\/)/i.test(rawHref)) {
          const safeHref = rawHref.replace(/"/g, '&quot;');
          keptAttrs.push(`href="${safeHref}"`);
          if (!rawHref.startsWith('/')) {
            keptAttrs.push('target="_blank"', 'rel="noopener noreferrer"');
          }
        }
      }

      if (BLOCK_ALIGN_TAGS.has(tag)) {
        const alignMatch = attrs.match(/\btext-align\s*:\s*(left|center|right|justify)\b/i);
        if (alignMatch) {
          keptAttrs.push(`style="text-align: ${alignMatch[1].toLowerCase()}"`);
        }
      }

      return keptAttrs.length ? `<${tag} ${keptAttrs.join(' ')}>` : `<${tag}>`;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Zod helper for a sanitized plain-text field with length limits.
 * @example plainText('Name', 2, 50)
 */
export function plainText(label, min, max) {
  return z
    .string({ required_error: `${label} is required`, invalid_type_error: `${label} must be text` })
    .transform(stripHtml)
    .pipe(
      z
        .string()
        .min(min, `${label} must be at least ${min} characters`)
        .max(max, `${label} must be at most ${max} characters`),
    );
}
