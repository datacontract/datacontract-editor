import { StrictMode } from 'react'
import { defaultOdcsVersionEntry, odcsVersionsFromConfig } from './services/schemaRegistry.js';
import { createRoot } from 'react-dom/client'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
// Configure Monaco's loader to use the locally bundled module before any
// consumer (e.g. AiDiffPreviewModal) imports @monaco-editor/react.
import './lib/monaco-workers.js'
import App from './App.jsx'
import { I18nextProvider } from 'react-i18next'
import i18n from './i18n/index.js'
import { LocalFileStorageBackend } from './services/LocalFileStorageBackend.js'
import {getValueWithPath, setOverrideStore, setValueWithPath, removeValueWithPath, extractParseErrorMessage, extractParseErrorPos} from './store.js'
import { createAuthoritativeDefinitionsSlice } from './lib/authoritativeDefinitionsSlice.js';
import { createAutoValuesSlice } from './lib/autoValuesSlice.js';
import { createHostProblemsSlice } from './lib/hostProblemsSlice.js';
import { viewSwitch } from './lib/viewSwitch.js';
import { keepReferenceTargets } from './lib/keepReferenceTargets.js';
import { createBrowsePanelSlice } from './components/browse/browsePanelSlice.js';
import { createDiagramHistorySlice } from './components/diagram/diagramHistorySlice.js';
import { registerTool, unregisterTool, clearTools } from './ai/index.js'
import { toolTemplates, createTool, registerBuiltInTools } from './services/aiTools.js'
import { DEFAULT_AI_CONFIG } from './config/defaults.js'
import './index.css'
import './App.css'
import './components/diagram/DiagramStyles.css'
import * as Yaml from "yaml";
import { parseYaml, updateYaml, setYamlFormatConfig } from './utils/yaml.js';
import { getStorageConfig } from './utils/persistence.js';
import { createTestActions } from './services/testRunner.js';
import { mergePersistedEmbedState } from './lib/embedPersistence.js';

/**
 * Data Contract Editor - Embeddable Component
 *
 * This module provides an easy way to embed the Data Contract Editor
 * into any HTML page or web application.
 */

// Store the active editor instance
let activeEditorInstance = null;

// Global store instance for the embedded editor
let globalEditorStore = null;
let globalBackend = null;

/**
 * Default configuration for the editor
 */
const DEFAULT_CONFIG = {
  // Container element (string selector or DOM element)
  container: '#datacontract-editor',

  // Initial YAML content
  yaml: 'apiVersion: "v3.2.0"\nkind: "DataContract"\nid: "example-id"\nversion: "0.0.1"\nstatus: "draft"\nname: "Example Data Contract"\n',

  // The ODCS versions the host supports, each with the JSON schema a document of that version is
  // validated against, e.g. [{ version: 'v3.2.0', schema: '<url>', default: true }, { version:
  // 'v3.1.0', schema: '<url>' }]. The default is what new contracts get and what the Migrate
  // action in Fundamentals targets; null means the built-in list (see schemaRegistry.js).
  odcsVersions: null,

  // Deprecated: a single schema URL for validation. Use odcsVersions instead; when both are
  // absent the built-in default schema is used.
  schemaUrl: null,

  // Available server types (null = all, array = filtered list)
  serverTypes: null,

  // Available views (yaml, form, diagram)
  availableViews: ['yaml', 'form', 'diagram'],

  // Initial view
  initialView: 'form',

  // Test configuration
  tests: {
    enabled: false,
    dataContractCliApiServerUrl: null, // null means use relative /test endpoint
    showSettings: true, // Show settings button to configure API server URL
    helpText: null, // Custom help text (HTML string) - replaces default CLI instructions
  },

  // UI language as a BCP-47 tag (e.g. 'en', 'de'). When the host passes one (embedded
  // use, e.g. entropy-data) it wins. When omitted (standalone, e.g. editor.datacontract.com)
  // the i18n language detector resolves it (?lang / localStorage, then English — the browser
  // locale is never auto-detected). See src/i18n/index.js. Unknown/unsupported tags fall
  // back to English.
  locale: null,

  // Editor mode: 'SERVER' (default), 'DESKTOP', 'CLI', or 'EMBEDDED'
  // - SERVER: Server mode with full menu
  // - DESKTOP: Desktop mode with file operations in menu
  // - CLI: CLI mode (datacontract edit) editing a single local file: Save button only, no menu
  // - EMBEDDED: Embedded mode with Cancel/Delete/Save buttons, no menu
  mode: 'SERVER',

  // Path of the file being edited, shown in the header (used by CLI mode)
  filePath: null,

  // Callbacks
  onSave: null,        // (yaml, { markers, yamlParseError }) => void | false, or a promise of it
  onCancel: null,      // () => void - only for EMBEDDED mode
  onDelete: null,      // () => void - only for EMBEDDED mode
  showDelete: true,    // boolean - show Delete button in EMBEDDED mode (default: true)
  saveLabel: null,     // string - custom label for Save button in EMBEDDED mode (default: localized "Save")
	titlePrefix: null,

  // Semantic ontology tree browser (the tree may also include business definitions)
  // { baseUrl, pageParam, queryParam, definitionAcceptHeader, batchResolveUrl }
  // When semantics.batchResolveUrl is set, authoritativeDefinitions are batch-fetched
  // on load (POST { urls } -> { url: data }).
  semantics: null,

  // Data products browse panel: { upstreamUrl, productsUrl, contractsBaseUrl }.
  // upstreamUrl returns the upstream data products (schemas inlined) of the
  // data product(s) this contract belongs to; productsUrl lists all data
  // products with contracts ([{externalId, name}]); each product's contracts
  // load lazily from `${contractsBaseUrl}/{externalId}/contracts`.
  dataProducts: null,

  // Assets browse panel: { url, catalogUrl, serversUrl, serverDefaultsUrl, assetDetailsUrlTemplate }. While the
  // document has servers, the editor POSTs { servers } to url and expects
  // [{ server, type, assets: [{ externalId, name, type, description, iconUrl,
  // physicalName, properties: [...] }] }], one entry per posted server.
  // Without servers, it browses the whole catalog with GETs to catalogUrl:
  // no parameter for the top level of the asset tree, ?parent=<externalId> for
  // the children of an asset, ?query=<text> (3+ characters) to search. Each
  // returns { assets: [{ ...as above, hasChildren }], truncated }.
  // A server reported with complete: false (its location does not point at one
  // schema yet) browses catalogUrl?serverType=<type> instead, then expands by parent.
  // serversUrl feeds the server typeahead: GET ?query=<text>
  // returns [{ assetExternalId, name, qualifiedName, assetType, iconUrl, server }],
  // and picking one fills the server's type and location (never an assetId).
  // serverDefaultsUrl (optional): GET ?serverType=<type> once the user picks a
  // server's type returns { <field>: <value> }, e.g. { host, port }, which
  // fills the fields of that server that are still empty.
  assets: null,

  // Derived ("Auto") values for custom properties configured with `auto: true`: { url }.
  // The editor POSTs { yaml } to url and expects
  // { properties: { <property>: { values: [...], detail?, warning? } } }. See CUSTOMIZATION.md.
  autoValues: null,

  // Problems of the document that only the host can find: { url }. The editor POSTs { yaml } to url
  // whenever editing pauses and expects { problems: [{ message, line }] }, lines counted from 1.
  // They are listed and marked like the problems the editor finds itself.
  problems: null,

  managedTags: [], // [{tag: 'tag1', href: 'https://...'}, ...]
  allowUnmanagedTags: true,

  // Data products referencing this contract via a port. When non-empty the ID (`id`) field is
  // locked, since renaming would break those references. [{name, externalId}, ...]
  dataProductsUsingContract: [],

  // For a contract that is not saved yet: the ID (`id`) follows the name typed in the form, as a
  // slug ("My Orders" -> "my-orders"), until the user types an ID of their own. Leave it off for
  // saved contracts, since a new ID breaks links to them.
  idFollowsName: false,

  // Optional lists for dropdowns (if not provided, text fields are used)
  // Teams the contract can be assigned to. When set, the Team section shows a searchable team
  // picker (written to team.name) and hides the other team fields behind "Override fields".
  // [{ id, name, description?, type?, parentId?, icon?, selectable? }]: id is the value written to
  // team.name, parentId nests an entry under another entry's id, icon is an image URL, and
  // selectable: false shows an entry for structure (e.g. a parent domain) without letting it be picked.
  teams: null,
  domains: null,       // Array of {id: string, name: string} or null

  // The organization's custom quality checks, offered for quality rules of type "Custom (pre-defined)"
  // (type: custom, engine: datacontract-cli). [{ id, name?, description?, dimension?, href?,
  // arguments: [{ name, type: 'any'|'number'|'identifier', required, default? }], usesColumn,
  // expectedResult: { comparator, value } | null }]: id is written to implementation.check and matched
  // regardless of case; usesColumn marks checks that only work on a property. null = no list.
  customQualityChecks: null,

  // Custom backend
  backend: null,

  // Show/hide the preview panel on the right side
  showPreview: true,

  // Base path for assets (workers, etc.) - auto-detected if not provided
  basePath: null,

  // Customizations configuration
  // See CUSTOMIZATION.md for full documentation
  customizations: null,

  // AI Assistant configuration
  // Requires an OpenAI-compatible or Anthropic endpoint
  // Uses build-time defaults from VITE_AI_* env vars, can be overridden
  ai: {
    ...DEFAULT_AI_CONFIG,
    headers: {}, // Additional headers (for custom auth, etc.)
    tools: [], // Additional custom tools (MCP-like)
  },
};

/**
 * Create a custom Zustand store with configuration
 */
function createConfiguredStore(config) {
  const odcsVersions = odcsVersionsFromConfig(config);
  const storageBackend = config.backend || new LocalFileStorageBackend();
  globalBackend = storageBackend;

	const storeConfig = (set, get) => {
		const authoritativeDefinitionsSlice = createAuthoritativeDefinitionsSlice(set, get);
		const actions = {
			setYaml: (newYaml) => {
				try {
					const yamlParts = Yaml.parse(newYaml);
					set({yaml: newYaml, isDirty: true, yamlParts, yamlParseError: null, yamlParseErrorPos: null});
				} catch(e) {
					set({yaml: newYaml, isDirty: true, yamlParseError: extractParseErrorMessage(e), yamlParseErrorPos: extractParseErrorPos(e)});
				}
			},
			loadYaml: (newYaml) => {
				get().setYaml(newYaml);
				get().resetDiagramHistory();
				set({ baselineYaml: newYaml, isDirty: false });
				get().collectAndFetchAuthoritativeDefinitions();
			},
			getValue: (path) => getValueWithPath(get().yamlParts, path),
			setValue: (path, value) => {
				const newYamlParts = setValueWithPath(get().yamlParts, path, value);
				set({yamlParts: newYamlParts, yaml: updateYaml(get().yaml, newYamlParts), isDirty: true})
			},
			setName: (path, name) => {
				const { yamlParts } = get();
				const newYamlParts = keepReferenceTargets(yamlParts, setValueWithPath(yamlParts, `${path}.name`, name.trim()));
				set({yamlParts: newYamlParts, yaml: updateYaml(get().yaml, newYamlParts), isDirty: true})
			},
			removeValue: (path) => {
				const newYamlParts = removeValueWithPath(get().yamlParts, path);
				set({yamlParts: newYamlParts, yaml: updateYaml(get().yaml, newYamlParts), isDirty: true})
			},
			markClean: () => set({ isDirty: false }),
			clearSaveInfo: () => set({ lastSaveInfo: null }),
			addNotification: (notification) => {
				const id = Date.now() + Math.random();
				const newNotification = {
					id,
					type: 'info',
					duration: 3000,
					...notification,
				};
				set((state) => ({
					notifications: [...state.notifications, newNotification]
				}));

				if (newNotification.duration > 0) {
					setTimeout(() => {
						set((state) => ({
							notifications: state.notifications.filter(n => n.id !== id)
						}));
					}, newNotification.duration);
				}

				return id;
			},
			removeNotification: (id) => set((state) => ({
				notifications: state.notifications.filter(n => n.id !== id)
			})),
			togglePreview: () => set((state) => ({
				isPreviewVisible: !state.isPreviewVisible,
				isWarningsVisible: state.isPreviewVisible ? false : false,
				isTestResultsVisible: state.isPreviewVisible ? false : false,
			})),
			toggleWarnings: () => set((state) => ({
				isWarningsVisible: !state.isWarningsVisible,
				isPreviewVisible: state.isWarningsVisible ? false : false,
				isTestResultsVisible: state.isWarningsVisible ? false : false,
			})),
			toggleTestResults: () => set((state) => ({
				isTestResultsVisible: !state.isTestResultsVisible,
				isPreviewVisible: state.isTestResultsVisible ? false : false,
				isWarningsVisible: state.isTestResultsVisible ? false : false,
			})),
			// read the URL from store state to pick up settings changes
			...createTestActions(set, get, (editorConfig) => editorConfig?.tests?.dataContractCliApiServerUrl || config.tests?.dataContractCliApiServerUrl || ''),
			clearTestResults: () => set({ testResults: [] }),
			setMarkers: (markers) => set({ markers }),
			setView: (view) => set((state) => viewSwitch(state, view)),
			setSelectedDiagramSchemaIndex: (index) => set({ selectedDiagramSchemaIndex: index }),
			setSchemaInfo: (schemaUrl, schemaData) => set({ schemaUrl, schemaData }),
			loadFromFile: async () => {
				try {
					const yamlContent = await storageBackend.loadYamlFile();
					get().setYaml(yamlContent);
					get().resetDiagramHistory();
					set({ baselineYaml: yamlContent });
					return yamlContent;
				} catch (error) {
					if (error.message !== 'File selection cancelled') {
						throw error;
					}
				}
			},
			saveToFile: async (suggestedName = 'datacontract.yaml') => {
				const { yaml } = get();

				// Use custom onSave callback if provided
				if (config.onSave) {
					const { markers, yamlParseError } = get();
					const result = await config.onSave(yaml, { markers, yamlParseError });
					if (result !== false) {
						// Editing may have gone on while the host was saving.
						set({ isDirty: get().yaml !== yaml, baselineYaml: yaml });
					}
					return;
				}

				await storageBackend.saveYamlFile(yaml, suggestedName);
				set({ isDirty: false, baselineYaml: yaml });
			},
			toggleMobileSidebar: () => set((state) => ({
				isMobileSidebarOpen: !state.isMobileSidebarOpen,
			})),
			closeMobileSidebar: () => set({ isMobileSidebarOpen: false }),
			// AI panel actions
			toggleAiPanel: () => set((state) => ({
				isAiPanelOpen: !state.isAiPanelOpen,
			})),
			closeAiPanel: () => set({ isAiPanelOpen: false }),
			openAiPanel: () => set({ isAiPanelOpen: true }),
			// AI change management
			setPendingAiChange: (change) => set({ pendingAiChange: change }),
			clearPendingAiChange: () => set({ pendingAiChange: null }),
			setLastAppliedAiChange: (change) => set({ lastAppliedAiChange: change }),
			unapplyAiChange: () => {
				const { lastAppliedAiChange } = get();
				if (lastAppliedAiChange?.previousYaml) {
					get().setYaml(lastAppliedAiChange.previousYaml);
					set({ lastAppliedAiChange: null });
				}
			},
			// AI chat state
			resetAiChat: () => set((state) => ({ aiChatResetKey: (state.aiChatResetKey || 0) + 1, aiChatHasMessages: false })),
			setAiChatHasMessages: (hasMessages) => set({ aiChatHasMessages: hasMessages }),
		};

		return {
			yaml: config.yaml,
			yamlParts: Yaml.parse(config.yaml),
			baselineYaml: config.yaml, // Set initial YAML as baseline for diff view
			isDirty: false,
			// the diagram takes the full width, so a diagram start keeps the preview for later
			isPreviewVisible: config.initialView !== 'diagram',
			isWarningsVisible: false,
			isTestResultsVisible: false,
			rightPaneBeforeDiagram: config.initialView === 'diagram' ? 'preview' : null, // right pane hidden on entering the diagram, restored on leaving it
			isTestRunning: false,
			isMobileSidebarOpen: false,
			isAiPanelOpen: false,
			aiChatResetKey: 0,
			aiChatHasMessages: false,
			pendingAiChange: null,
			lastAppliedAiChange: null,
			testResults: [],
			markers: [],
			yamlParseError: null,
			yamlParseErrorPos: null,
			pendingScrollToPos: null,
			currentView: config.initialView,
			odcsVersions,
			schemaUrl: defaultOdcsVersionEntry(odcsVersions).schema,
			schemaData: null,
			yamlCursorLine: 1,
			lastSaveInfo: null,
			notifications: [],
			selectedDiagramSchemaIndex: null, // Currently selected schema in diagram view
			// Store editor config for components to access
			editorConfig: {
				mode: config.mode,
				filePath: config.filePath,
				onCancel: config.onCancel,
				onDelete: config.onDelete,
				showDelete: config.showDelete,
				saveLabel: config.saveLabel,
				titlePrefix: config.titlePrefix,
				semantics: config.semantics,
				dataProducts: config.dataProducts,
				assets: config.assets,
				autoValues: config.autoValues,
				problems: config.problems,
        managedTags: config.managedTags,
        allowUnmanagedTags: config.allowUnmanagedTags,
				dataProductsUsingContract: config.dataProductsUsingContract,
				idFollowsName: config.idFollowsName,
				teams: config.teams,
				domains: config.domains,
				customQualityChecks: config.customQualityChecks,
				tests: config.tests,
				customizations: config.customizations,
				ai: config.ai,
				csrf: config.csrf,
			},
			...authoritativeDefinitionsSlice,
			...createAutoValuesSlice(set, get),
			...createHostProblemsSlice(set, get),
			...createBrowsePanelSlice(set),
			...createDiagramHistorySlice(set, get),
			...actions,
		};
	};

  // Backward compat: only apply enablePersistence when persistence is not explicitly set
  let persistence = config.persistence;
  if (persistence === undefined) {
    if (config.enablePersistence === true) persistence = 'localStorage';
    else persistence = 'none';
  }

  const storageConfig = getStorageConfig(persistence);

  if (storageConfig) {
    return create()(
      persist(storeConfig, {
        name: 'editor-store',
        storage: storageConfig,
        partialize: ({ authoritativeDefinitions, hostProblems, isTestRunning, ...rest }) => rest, // eslint-disable-line no-unused-vars
        // Deep-merge editorConfig on rehydrate (mirrors src/store.js). The default
        // shallow merge lets a stale persisted editorConfig replace the one just
        // built from init() config — which hides the AI assistant when it was
        // enabled after the store was first persisted. See embedPersistence.js.
        merge: (persistedState, currentState) =>
          mergePersistedEmbedState(persistedState, currentState, { builtInYaml: DEFAULT_CONFIG.yaml }),
      })
    );
  } else {
    return create()(storeConfig);
  }
}

/**
 * Initialize the Data Contract Editor
 *
 * @param {Object} userConfig - Configuration options
 * @returns {Object} Editor instance with control methods
 */
export function init(userConfig = {}) {
  // Merge user config with defaults
  const config = { ...DEFAULT_CONFIG, ...userConfig };

  // Locale: an explicit host-supplied locale wins (embedded). Otherwise leave the
  // language to the detector configured in ./i18n (standalone: ?lang / localStorage, then
  // English — never the browser locale), and keep <html lang> in sync since the editor owns
  // the page in that case.
  if (config.locale) {
    i18n.changeLanguage(config.locale);
  } else if (typeof document !== 'undefined') {
    const syncHtmlLang = (lng) => { document.documentElement.lang = lng; };
    syncHtmlLang(i18n.resolvedLanguage || 'en');
    i18n.off('languageChanged', syncHtmlLang);
    i18n.on('languageChanged', syncHtmlLang);
  }

  // Set up base path for workers if provided
  if (config.basePath && typeof window !== 'undefined') {
    window.__DATACONTRACT_EDITOR_BASE_PATH__ = config.basePath;
  }

  // Get container element
  let containerElement;
  if (typeof config.container === 'string') {
    containerElement = document.querySelector(config.container);
    if (!containerElement) {
      throw new Error(`Container element not found: ${config.container}`);
    }
  } else if (config.container instanceof HTMLElement) {
    containerElement = config.container;
  } else {
    throw new Error('Container must be a CSS selector string or HTMLElement');
  }

  // Destroy existing instance if any
  if (activeEditorInstance) {
    activeEditorInstance.destroy();
  }

  // Clear any previously registered tools and re-register built-in tools
  clearTools();
  registerBuiltInTools();

  // Register custom tools from config
  if (config.ai?.tools?.length > 0) {
    for (const tool of config.ai.tools) {
      if (tool.name && tool.description && tool.parameters && tool.handler) {
        registerTool(tool.name, {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        }, tool.handler);
      }
    }
  }

  // Apply yamlFormat customizations before creating the store
  if (config.customizations?.yamlFormat) {
    setYamlFormatConfig(config.customizations.yamlFormat);
  }

  // Create the store with configuration
  globalEditorStore = createConfiguredStore(config);

  // Inject the configured store so all components will use it
  setOverrideStore(globalEditorStore);

  // The initial yaml is seeded straight into store state (see createConfiguredStore's
  // returned state), so loadYaml's batch trigger never runs for it. Kick off the
  // authoritativeDefinitions batch-resolve once on open; without this it only fires on a
  // later loadYaml (re-open/import/AI apply), so links stay unresolved on first paint.
  // No-op when semantics.batchResolveUrl is unset or the contract has no resolvable links.
  globalEditorStore.getState().collectAndFetchAuthoritativeDefinitions();

  // Create root and render
  const root = createRoot(containerElement);

  root.render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <App />
      </I18nextProvider>
    </StrictMode>
  );

  // Create the instance API
  const instance = {
    /**
     * Get current YAML content
     */
    getYaml() {
      return globalEditorStore.getState().yaml;
    },

    /**
     * Set YAML content
     */
    setYaml(yaml) {
      globalEditorStore.getState().loadYaml(yaml);
    },

    /**
     * Check if editor has unsaved changes
     */
    isDirty() {
      return globalEditorStore.getState().isDirty;
    },

    /**
     * Set the current view
     */
    setView(view) {
      if (!config.availableViews.includes(view)) {
        throw new Error(`View "${view}" is not available. Available views: ${config.availableViews.join(', ')}`);
      }
      globalEditorStore.getState().setView(view);
    },

    /**
     * Get current view
     */
    getView() {
      return globalEditorStore.getState().currentView;
    },

    /**
     * Run tests
     */
    async runTest(server) {
      return globalEditorStore.getState().runTest(server);
    },

    /**
     * Cancel the running test
     */
    cancelTest() {
      globalEditorStore.getState().cancelTest();
    },

    /**
     * Get validation markers
     */
    getMarkers() {
      return globalEditorStore.getState().markers;
    },

    /**
     * Subscribe to state changes
     */
    subscribe(callback) {
      return globalEditorStore.subscribe(callback);
    },

    /**
     * Destroy the editor instance
     */
    destroy() {
      clearTools();
      root.unmount();
      setOverrideStore(null);
      activeEditorInstance = null;
      globalEditorStore = null;
      globalBackend = null;
    },

    /**
     * Get the store (for advanced usage)
     */
    getStore() {
      return globalEditorStore;
    },

    // AI Tool Management API
    ai: {
      /**
       * Register a custom AI tool
       * @param {object} tool - Tool definition with name, description, parameters, and handler
       */
      registerTool(tool) {
        if (!tool.name || !tool.description || !tool.parameters || !tool.handler) {
          throw new Error('Tool must have name, description, parameters, and handler');
        }
        registerTool(tool.name, {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters,
        }, tool.handler);
      },

      /**
       * Unregister an AI tool by name
       * @param {string} name - Tool name
       */
      unregisterTool(name) {
        unregisterTool(name);
      },

      /**
       * Clear all registered AI tools (except built-in ones)
       */
      clearTools() {
        clearTools();
      },

      /**
       * Tool creation helpers (MCP-like patterns)
       */
      helpers: toolTemplates,

      /**
       * Create a custom tool definition
       */
      createTool,
    },
  };

  activeEditorInstance = instance;
  return instance;
}

/**
 * Get the active editor instance
 */
export function getInstance() {
  return activeEditorInstance;
}

/**
 * Export store and backend for use by App components
 * This allows the App to use the configured store when embedded
 */
export function getEditorStore() {
  return globalEditorStore;
}

export function getFileStorageBackend() {
  return globalBackend;
}

export { parseYaml };

/**
 * Runtime config helpers used by the standalone index.html bootstrap:
 * - loadCustomizationYaml: fetch/parse a customization.yaml served next to the app.
 * - loadRuntimeConfig: fetch /config.json (Docker deployments) and fold in customization.yaml.
 * - buildEditorConfig: turn that runtime config into an init() config fragment.
 * - buildDocumentConfig: the initial data contract and schemas of that runtime config, for init().
 * See CUSTOMIZATION.md and CONFIGURATION.md.
 */
export { loadCustomizationYaml, loadRuntimeConfig, buildEditorConfig, buildDocumentConfig } from './config/runtimeConfig.js';
