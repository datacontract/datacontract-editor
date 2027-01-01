import DOMPurify from 'dompurify';

/**
 * Makes HTML that was rendered from contract text safe to insert into the page.
 * Contracts come from other people (share links, files, the embedding host), so
 * scripts, event handlers and javascript: links must not survive.
 */
export const sanitizeHtml = (html) => DOMPurify.sanitize(html, {
  USE_PROFILES: { html: true },
  FORBID_TAGS: ['style', 'form'],
  FORBID_ATTR: ['style'],
});
