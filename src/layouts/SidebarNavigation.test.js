import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ state: null, schemaHasContext: true }));

vi.mock('../store.js', () => ({
    useEditorStore: (selector) => selector(mock.state),
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key) => key }),
}));
vi.mock('../hooks/useSchemaCapability.js', () => ({
    useSchemaDefinesProperty: () => mock.schemaHasContext,
    useDocumentSupportsSchemaVersion: () => true,
}));

vi.stubGlobal('React', React);
const { default: SidebarNavigation } = await import('./SidebarNavigation.jsx');

afterAll(() => vi.unstubAllGlobals());

const renderNavigation = () => renderToStaticMarkup(
    React.createElement(MemoryRouter, null, React.createElement(SidebarNavigation))
);

beforeEach(() => {
    const values = {
        schema: [{ name: 'Customers' }],
        servers: [{ server: 'Warehouse', type: 'postgres' }],
    };
    mock.state = {
        editorConfig: { customizations: null },
        getValue: (path) => values[path],
        setView: vi.fn(),
        currentView: 'form',
        selectedDiagramSchemaIndex: null,
        isMobileSidebarOpen: false,
        closeMobileSidebar: vi.fn(),
    };
    mock.schemaHasContext = true;
});

describe('SidebarNavigation customization', () => {
    it('shows pricing and the schema and server links by default', () => {
        const html = renderNavigation();

        expect(html).toContain('href="/pricing"');
        expect(html).toContain('href="/schemas/0"');
        expect(html).toContain('href="/servers/0"');
    });

    it('hides the configured root sections and their child links', () => {
        mock.state.editorConfig.customizations = {
            dataContract: {
                root: {
                    standardProperties: [
                        { property: 'price', hidden: true },
                        { property: 'schema', hidden: true },
                        { property: 'servers', hidden: true },
                    ],
                },
            },
        };
        const html = renderNavigation();

        expect(html).not.toContain('href="/pricing"');
        expect(html).not.toContain('href="/schemas');
        expect(html).not.toContain('href="/servers');
        expect(html).toContain('href="/overview"');
        expect(html).toContain('href="/team"');
    });

    it('supports object-format overrides without hiding the aggregate overview', () => {
        mock.state.editorConfig.customizations = {
            dataContract: {
                root: {
                    standardProperties: {
                        price: { hidden: false },
                        servers: { hidden: true },
                        info: { hidden: true },
                    },
                },
                schema: { standardProperties: [{ property: 'price', hidden: true }] },
            },
        };
        const html = renderNavigation();

        expect(html).toContain('href="/pricing"');
        expect(html).toContain('href="/overview"');
        expect(html).not.toContain('href="/servers');
    });
});
