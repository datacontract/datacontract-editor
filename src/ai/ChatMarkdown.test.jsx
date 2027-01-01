import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ChatMarkdown from './ChatMarkdown.jsx';

const render = (text) => renderToStaticMarkup(<ChatMarkdown>{text}</ChatMarkdown>);

describe('ChatMarkdown', () => {
  it('shows an image as a link, so that nothing is loaded from its address', () => {
    const html = render('![chart](https://example.com/?q=secret)');

    expect(html).not.toMatch(/<img|<link/);
    expect(html).toContain('<a href="https://example.com/?q=secret" target="_blank" rel="noopener noreferrer">chart</a>');
  });

  it('keeps the formatting', () => {
    expect(render('**bold** and `code`')).toBe('<p><strong>bold</strong> and <code>code</code></p>');
  });
});
