import { describe, expect, it } from 'vitest';
import { schemaCommentUrl } from './schemaComment.js';

describe('schemaCommentUrl', () => {
  it.each([
    ['# yaml-language-server: $schema=https://example.com/s.json\nid: a', 'https://example.com/s.json'],
    ['id: a\n# $schema: https://example.com/s.json\n', 'https://example.com/s.json'],
    ['# yaml-language-server: $schema=./local.json\r\nid: a', 'file:///local.json'],
    ['# yaml-language-server: $schema=//[\nid: a', null],
    ['# a comment\nid: a', null],
    ['id: "$schema=https://example.com/s.json"', null],
    ['', null],
    [undefined, null],
  ])('reads %j', (yaml, url) => {
    expect(schemaCommentUrl(yaml)).toBe(url);
  });
});
