import { describe, expect, it } from 'vitest';
import { filterNavigationItems } from './navigationUtils.js';

describe('filterNavigationItems', () => {
    const items = [
        { id: 'overview' },
        { id: 'pricing', yamlProperty: 'price' },
        { id: 'servers', yamlProperty: 'servers' },
        { id: 'context', yamlProperty: 'context' },
    ];

    it('hides navigation items whose root property is customized as hidden', () => {
        const visibleItems = filterNavigationItems(items, ['price', 'servers'], true);

        expect(visibleItems.map((item) => item.id)).toEqual(['overview', 'context']);
    });

    it('keeps the existing schema-based context visibility rule', () => {
        const visibleItems = filterNavigationItems(items, [], false);

        expect(visibleItems.map((item) => item.id)).toEqual(['overview', 'pricing', 'servers']);
    });

    it('hides context when it is configured as hidden, even if the schema defines it', () => {
        const visibleItems = filterNavigationItems(items, ['context'], true);

        expect(visibleItems.map((item) => item.id)).toEqual(['overview', 'pricing', 'servers']);
    });
});
