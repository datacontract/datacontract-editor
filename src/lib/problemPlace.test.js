import { describe, expect, it } from 'vitest';
import { locate } from './problemPlace.js';

const placesOf = (yaml, markers) => locate(yaml, markers).map(({ place }) => place);

const yaml = `id: orders
tags: [a, made-up]
servers:
  - server: production
    type: s3
  - {type: s3}
schema:
  - name: orders
    tags:
      - x
    properties:
      - name: total
        logicalType: decimal
      - logicalType: string
      - name: address
        properties:
          - name: city
            rule: x
`;
const lines = yaml.split('\n');

/** A marker on the text in the given line, or on its first character only. */
function on(line, text, length = text.length) {
  const startColumn = lines[line - 1].indexOf(text) + 1;
  return { startLineNumber: line, startColumn, endLineNumber: line, endColumn: startColumn + length };
}
const place = (...args) => placesOf(yaml, [on(...args)])[0];

describe('placesOf', () => {
  it('names tables and columns without the lists they are in', () => {
    expect(place(13, 'decimal')).toBe('orders / total / logicalType');
    expect(place(18, 'rule')).toBe('orders / address / city / rule');
  });

  it('names the list of a plain value', () => {
    expect(place(2, 'made-up')).toBe('tags');
    expect(place(10, '- x')).toBe('orders / tags');
  });

  it('names other entries with their list, and numbers those without a name', () => {
    expect(place(5, 's3')).toBe('servers / production / type');
    expect(place(6, 's3')).toBe('servers / #2 / type');
    expect(place(14, 'string')).toBe('orders / properties / #2 / logicalType');
  });

  it('names the object that lacks a property, not its first key', () => {
    expect(place(1, 'id', 1)).toBe('');
    expect(place(12, 'name', 1)).toBe('orders / total');
    expect(place(6, '{', 1)).toBe('servers / #2');
  });

  it('names the key when the whole key is marked', () => {
    expect(place(1, 'id')).toBe('id');
  });

  it('has no place for a line that does not exist', () => {
    expect(placesOf('id: x', [{ startLineNumber: 9, startColumn: 1, endLineNumber: 9, endColumn: 2 }])).toEqual(['']);
  });

  it('copes with broken YAML and an empty document', () => {
    const marker = { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 2 };
    expect(placesOf('a: [b', [marker])).toHaveLength(1);
    expect(placesOf('', [marker])).toEqual(['']);
  });
});
