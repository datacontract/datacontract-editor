import { afterAll, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { parse } from 'yaml';

// The store feature-detects its storage backend at import.
vi.hoisted(() => {
  globalThis.window ??= {};
  globalThis.sessionStorage ??= {};
});

// These load an editor that needs a browser.
vi.mock('../components/ui/ObjectYamlEditor.jsx', () => ({ default: () => null }));
vi.mock('easymde', () => ({ default: class {} }));

// Render collapsed sections too.
vi.mock('@headlessui/react', async (importOriginal) => {
  const { createElement } = await import('react');
  const original = await importOriginal();
  return { ...original, DisclosurePanel: (props) => createElement(original.DisclosurePanel, { ...props, static: true }) };
});

import { defaultStoreConfig, setOverrideStore } from '../store.js';
import odcs320 from '../utils/fixtures/odcs-json-schema-v3.2.0.json';
import { Overview, TermsOfUse, Schemas, Schema, Pricing, Team, Support, Servers, Server, Roles, ServiceLevelAgreement, CustomProperties, Context } from './index.js';
import PropertyDetailsPanel from '../components/diagram/PropertyDetailsPanel.jsx';
import SidebarNavigation from '../layouts/SidebarNavigation.jsx';
import complete from './wrongValues.fixture.yaml?raw';

const PAGES = {
  '/overview': ['/overview', <Overview key="p" />],
  '/terms-of-use': ['/terms-of-use', <TermsOfUse key="p" />],
  '/context': ['/context', <Context key="p" />],
  '/schemas': ['/schemas', <Schemas key="p" />],
  '/schemas/0': ['/schemas/:schemaId', <Schema key="p" />],
  '/pricing': ['/pricing', <Pricing key="p" />],
  '/team': ['/team', <Team key="p" />],
  '/support': ['/support', <Support key="p" />],
  '/servers': ['/servers', <Servers key="p" />],
  '/servers/0': ['/servers/:serverId', <Server key="p" />],
  '/roles': ['/roles', <Roles key="p" />],
  '/sla': ['/sla', <ServiceLevelAgreement key="p" />],
  '/custom-properties': ['/custom-properties', <CustomProperties key="p" />],
};
const COLUMN = 'schema[0].properties[0]';

function render(contract, element, path = '/', route = '*') {
  // Server rendering reads a store's initial state, so each render gets a store of its own.
  setOverrideStore(create((set, get) => ({ ...defaultStoreConfig(set, get), schemaData: odcs320, yamlParts: contract })));
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><Routes><Route path={route} element={element} /></Routes></MemoryRouter>);
}

const VIEWS = {
  ...Object.fromEntries(Object.entries(PAGES).map(([path, [route, element]]) => [path, (contract) => render(contract, element, path, route)])),
  sidebar: (contract) => render(contract, <SidebarNavigation />),
  column: (contract) => render(contract, <PropertyDetailsPanel property={contract.schema?.[0]?.properties?.[0] ?? {}} propertyPath={COLUMN} onUpdate={() => {}} onDelete={() => {}} />),
};

function pathsIn(value, path = []) {
  const own = path.length ? [path] : [];
  return value && typeof value === 'object' ? [...own, ...Object.keys(value).flatMap((key) => pathsIn(value[key], [...path, key]))] : own;
}

function withValue(path, value) {
  const contract = parse(complete);
  path.slice(0, -1).reduce((node, key) => node[key], contract)[path.at(-1)] = value;
  return contract;
}

// The parts of the contract that a view reads, all others at the root without what is in them.
const SHOWN = {
  '/overview': ['tags', 'customProperties', 'authoritativeDefinitions'],
  '/terms-of-use': ['description'],
  '/context': ['context'],
  '/schemas': ['schema'],
  '/schemas/0': ['schema'],
  '/pricing': ['price'],
  '/team': ['team'],
  '/support': ['support'],
  '/servers': ['servers'],
  '/servers/0': ['servers'],
  '/roles': ['roles'],
  '/sla': ['slaProperties', 'schema'],
  '/custom-properties': ['customProperties'],
  sidebar: ['schema', 'servers'],
  column: ['schema'],
};
const WRONG_VALUES = [5, 'text', ['text'], [null], { a: 'text' }, null];

afterAll(() => setOverrideStore(null));

describe.each(Object.keys(VIEWS))('the form at %s', (view) => {
  const contract = parse(complete);
  const paths = pathsIn(contract).filter((path) => path.length === 1 || SHOWN[view].includes(path[0]));

  it('shows the complete contract', () => {
    expect(() => VIEWS[view](contract)).not.toThrow();
  });

  it('can be shown when a value has the wrong type', () => {
    // React also logs keys that are not unique, which wrong values can cause.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const crashes = [];
    for (const path of paths) {
      for (const wrong of WRONG_VALUES) {
        try {
          VIEWS[view](withValue(path, wrong));
        } catch (error) {
          crashes.push(`${path.join('.')} = ${JSON.stringify(wrong)}: ${error.message}`);
        }
      }
    }
    expect(crashes).toEqual([]);
  }, 60_000);
});
