import { useRef, useState, useEffect, useImperativeHandle, forwardRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import Editor, { DiffEditor } from '@monaco-editor/react';
import { configureMonacoYaml } from 'monaco-yaml';
import { useEditorStore } from '../../../store.js';
import { schemaCommentUrl } from '../../../utils/schemaComment.js';
import { loadSchema, mergeSchema } from '../../../services/schemaRegistry.js';
import { registerSchemaCompletionProvider } from '../../../services/schemaCompletionProvider.js';
import { toHostMarkers } from '../../../lib/hostProblemsSlice.js';

const YamlEditor = forwardRef(({ schemaUrl }, ref) => {
		const { t } = useTranslation();
		const yaml = useEditorStore((state) => state.yaml);
		const setYaml = useEditorStore((state) => state.setYaml);
    const editorRef = useRef(null);
    const [fetchedSchema, setFetchedSchema] = useState(null);
    const [schemaError, setSchemaError] = useState(null);
    const [showDiff, setShowDiff] = useState(false);
    const [diffRenderSideBySide, setDiffRenderSideBySide] = useState(true);
    const monacoYamlRef = useRef(null);
    const monacoRef = useRef(null);
    const completionProviderRef = useRef(null);
    const setMarkers = useEditorStore((state) => state.setMarkers);
    const setSchemaInfo = useEditorStore((state) => state.setSchemaInfo);
    const baselineYaml = useEditorStore((state) => state.baselineYaml);
    const customizations = useEditorStore((state) => state.editorConfig?.customizations);
    const currentView = useEditorStore((state) => state.currentView);
    const hostProblems = useEditorStore((state) => state.hostProblems);
    const refreshHostProblems = useEditorStore((state) => state.refreshHostProblems);
    const [mounted, setMounted] = useState(false);
    const location = useLocation();

    const hasChanges = yaml !== baselineYaml;

    // While the form/diagram view is active this editor is hidden and only
    // exists to produce validation markers. Applying an external value makes
    // Monaco replace the full document (re-tokenize, re-wrap, push an undo
    // stop), so feed it a debounced copy instead of every keystroke. In the
    // YAML view the live value is used, exactly as before.
    const [debouncedYaml, setDebouncedYaml] = useState(yaml);
    useEffect(() => {
        if (currentView === 'yaml') {
            setDebouncedYaml(yaml);
            return undefined;
        }
        const timer = setTimeout(() => setDebouncedYaml(yaml), 500);
        return () => clearTimeout(timer);
    }, [yaml, currentView]);
    const editorYaml = currentView === 'yaml' ? yaml : debouncedYaml;
    const commentUrl = useMemo(() => schemaCommentUrl(editorYaml), [editorYaml]);

    const handleEditorDidMount = (editor, monaco) => {
        editorRef.current = editor;
        monacoRef.current = monaco;
        setMounted(true);
        configureEditor(monaco);

        // Register ODCS schema completion provider
        if (!completionProviderRef.current) {
            completionProviderRef.current = registerSchemaCompletionProvider(monaco);
        }

        // Listen for marker changes and update the store
        const updateMarkers = () => {
            const model = editor.getModel();
            if (model) {
                const markers = monaco.editor.getModelMarkers({ resource: model.uri });
                setMarkers(markers);
            }
        };

        // Initial marker update
        updateMarkers();

        // Listen for marker changes
        const markerDisposable = monaco.editor.onDidChangeMarkers(() => {
            updateMarkers();
        });

        // Listen for model content changes to trigger validation
        const contentDisposable = editor.onDidChangeModelContent(() => {
            // Defer marker update to allow Monaco's validation to complete
            setTimeout(updateMarkers, 100);
        });

        // Listen for cursor position changes
        const cursorDisposable = editor.onDidChangeCursorPosition((e) => {
            const lineNumber = e.position.lineNumber;
            useEditorStore.setState({ yamlCursorLine: lineNumber });
        });

        // Clean up on unmount
        editor.onDidDispose(() => {
            markerDisposable.dispose();
            contentDisposable.dispose();
            cursorDisposable.dispose();
            if (completionProviderRef.current) {
                completionProviderRef.current.dispose();
                completionProviderRef.current = null;
            }
            setMarkers([]);
        });
    };

    // Load the schema through the registry (shared with validation, completion and AI tools)
    useEffect(() => {
        if (!schemaUrl || !schemaUrl.trim()) {
            setFetchedSchema(null);
            setSchemaError(null);
            setSchemaInfo(null, null);
            return undefined;
        }
        let cancelled = false;
        loadSchema(schemaUrl)
            .then(schemaData => {
                if (cancelled) return;
                setFetchedSchema(schemaData);
                setSchemaError(null);
                setSchemaInfo(schemaUrl, schemaData);
            })
            .catch(error => {
                if (cancelled) return;
                setSchemaError(`Failed to load schema: ${error.message}`);
                setFetchedSchema(null);
                setSchemaInfo(schemaUrl, null);
            });
        return () => { cancelled = true; };
    }, [schemaUrl, setSchemaInfo]);

    const configureEditor = (monaco) => {
        try {
            // Configure monaco-yaml with JSON Schema validation
            const monacoYaml = configureMonacoYaml(monaco, {
                // The schema is passed in below. With requests on, a comment in the contract
                // (see schemaCommentUrl) would make the browser call any address.
                enableSchemaRequest: false,
                hover: true,
                completion: true,
                validate: true,
                format: true,
                schemas: []
            });

            monacoYamlRef.current = monacoYaml;
        } catch (error) {
            console.warn('Failed to configure monaco-yaml:', error);
        }
    };

    // Validation is handled by monaco-yaml
    const doValidation = async () => {
        // monaco-yaml handles validation automatically
        // This method is kept for compatibility with parent component
        return [];
    };

    // Expose methods to parent component
    useImperativeHandle(ref, () => ({
        doValidation,
        getValue: () => editorRef.current?.getModel()?.getValue(),
        setValue: (value) => editorRef.current?.getModel()?.setValue(value),
        revealLine: (lineNumber, column = 1) => {
            if (editorRef.current) {
                editorRef.current.revealLineInCenter(lineNumber);
                editorRef.current.setPosition({ lineNumber, column });
                editorRef.current.focus();
            }
        }
    }));


    const handleChange = (value) => {
        if (setYaml) {
            setYaml(value);
        }
        // monaco-yaml handles validation automatically
    };

    // Update schema when it changes or customizations change
    useEffect(() => {
        if (monacoYamlRef.current && fetchedSchema) {
            try {
                const schema = mergeSchema(fetchedSchema, customizations);
                // Update monaco-yaml schemas
                monacoYamlRef.current.update({
                    enableSchemaRequest: false,
                    hover: true,
                    completion: true,
                    validate: true,
                    format: true,
                    schemas: [
                        {
                            uri: schemaUrl || 'http://myserver/schema.json',
                            // Scope validation to the main contract model so standalone
                            // YAML editors (e.g. custom-property object editors) are not
                            // validated against the ODCS schema.
                            fileMatch: ['datacontract.yaml'],
                            schema
                        },
                        // A schema comment wins over fileMatch, so its address gets the same schema.
                        ...(commentUrl && commentUrl !== schemaUrl ? [{ uri: commentUrl, fileMatch: [], schema }] : [])
                    ]
                });
            } catch (error) {
                console.warn('Failed to update schema:', error);
            }
        }
    }, [fetchedSchema, schemaUrl, commentUrl, customizations]);

    // Trigger marker update when YAML changes (e.g., from form updates)
    useEffect(() => {
        if (editorRef.current && monacoRef.current) {
            // Wait for Monaco's validation to complete
            setTimeout(() => {
                const model = editorRef.current.getModel();
                if (model) {
                    const markers = monacoRef.current.editor.getModelMarkers({ resource: model.uri });
                    setMarkers(markers);
                }
            }, 200);
        }
    }, [editorYaml, setMarkers]);

    // Ask the host once editing pauses. Its problems go to Monaco under an owner of their own, so
    // that monaco-yaml doesn't clear them, and reach the store with all other markers.
    useEffect(() => {
        const timer = setTimeout(() => refreshHostProblems(), 600);
        return () => clearTimeout(timer);
    }, [yaml, refreshHostProblems]);

    useEffect(() => {
        const model = editorRef.current?.getModel();
        if (!mounted || !model) return;
        const { editor, MarkerSeverity } = monacoRef.current;
        editor.setModelMarkers(model, 'host', toHostMarkers(hostProblems, model, MarkerSeverity));
    }, [hostProblems, mounted]);

    // Scroll to specific line when requested from navigation
    useEffect(() => {
        const scrollToLine = location.state?.scrollToLine;
        if (scrollToLine && editorRef.current) {
            editorRef.current.revealLineInCenter(scrollToLine);
            editorRef.current.setPosition({ lineNumber: scrollToLine, column: 1 });
            editorRef.current.focus();
        }
    }, [location.state?.scrollToLine]);

    // Scroll to position when requested via store (e.g., from parse error modal)
    const pendingScrollToPos = useEditorStore((state) => state.pendingScrollToPos);
    useEffect(() => {
        if (pendingScrollToPos && editorRef.current && monacoRef.current) {
            const { line, col } = pendingScrollToPos;
            const editor = editorRef.current;
            const monaco = monacoRef.current;

            editor.revealLineInCenter(line);
            editor.setPosition({ lineNumber: line, column: col || 1 });
            editor.focus();

            // Highlight the error line for 1 second
            const decorations = editor.deltaDecorations([], [{
                range: new monaco.Range(line, 1, line, 1),
                options: {
                    isWholeLine: true,
                    className: 'yaml-error-line-highlight',
                    overviewRuler: { color: '#ef4444', position: monaco.editor.OverviewRulerLane.Full },
                },
            }]);
            setTimeout(() => {
                editor.deltaDecorations(decorations, []);
            }, 1000);

            useEditorStore.setState({ pendingScrollToPos: null });
        }
    }, [pendingScrollToPos]);

    return (
        <div className="h-full w-full flex flex-col">
            {/* Edit / Changes toggle bar */}
            <div className="flex items-center justify-between px-3 py-1.5 bg-gray-100 border-b border-gray-200">
                <div className="flex items-center gap-1">
                    <button
                        onClick={() => setShowDiff(false)}
                        className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                            !showDiff
                                ? 'bg-white text-gray-900 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                        }`}
                    >
                        {t('code.diff.edit')}
                    </button>
                    <button
                        onClick={() => setShowDiff(true)}
                        className={`px-3 py-1 text-xs font-medium rounded transition-colors inline-flex items-center gap-1.5 ${
                            showDiff
                                ? 'bg-white text-gray-900 shadow-sm'
                                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                        }`}
                    >
                        Diff
                        {hasChanges && (
                            <span className="inline-block w-2 h-2 rounded-full bg-amber-500"></span>
                        )}
                    </button>
                </div>
                {showDiff && (
                    <div className="flex items-center gap-1">
                        <button
                            onClick={() => setDiffRenderSideBySide(true)}
                            className={`px-2 py-0.5 text-xs rounded ${
                                diffRenderSideBySide
                                    ? 'bg-white text-gray-900 shadow-sm'
                                    : 'text-gray-500 hover:text-gray-700'
                            }`}
                        >
                            {t('code.diff.split')}
                        </button>
                        <button
                            onClick={() => setDiffRenderSideBySide(false)}
                            className={`px-2 py-0.5 text-xs rounded ${
                                !diffRenderSideBySide
                                    ? 'bg-white text-gray-900 shadow-sm'
                                    : 'text-gray-500 hover:text-gray-700'
                            }`}
                        >
                            {t('code.diff.unified')}
                        </button>
                    </div>
                )}
            </div>

            {schemaError && (
                <div className="bg-red-50 border-l-4 border-red-400 p-4 mb-2">
                    <div className="flex">
                        <div className="ml-3">
                            <p className="text-sm text-red-700">
                                <strong>{t('code.schemaError')}</strong> {schemaError}
                            </p>
                        </div>
                    </div>
                </div>
            )}
            <div className="flex-1">
                {showDiff ? (
                    hasChanges ? (
                        <DiffEditor
                            original={baselineYaml || ''}
                            modified={yaml || ''}
                            language="yaml"
                            theme="light"
                            onMount={(editor) => {
                                // Get the modified (right) editor and listen for changes
                                const modifiedEditor = editor.getModifiedEditor();
                                modifiedEditor.onDidChangeModelContent(() => {
                                    const newValue = modifiedEditor.getValue();
                                    if (setYaml && newValue !== yaml) {
                                        setYaml(newValue);
                                    }
                                });
                            }}
                            options={{
                                renderSideBySide: diffRenderSideBySide,
                                minimap: { enabled: false },
                                scrollBeyondLastLine: false,
                                fontSize: 12,
                                lineNumbers: 'on',
                                wordWrap: diffRenderSideBySide ? 'off' : 'on',
                                automaticLayout: true,
                                originalEditable: false,
                                ignoreTrimWhitespace: true,
                                enableSplitViewResizing: true,
                                stickyScroll: { enabled: false },
                            }}
                        />
                    ) : (
                        <div className="h-full flex items-center justify-center text-gray-500 bg-gray-50">
                            <div className="text-center">
                                <svg
                                    className="mx-auto h-12 w-12 text-gray-400"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    aria-hidden="true"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth={2}
                                        d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                                    />
                                </svg>
                                <h3 className="mt-2 text-sm font-medium">{t('code.noChanges.title')}</h3>
                                <p className="mt-1 text-sm">{t('code.noChanges.description')}</p>
                            </div>
                        </div>
                    )
                ) : (
                    <Editor
                        height="100%"
                        language="yaml"
                        path="datacontract.yaml"
                        value={editorYaml || '# Enter your YAML here\n'}
                        onChange={handleChange}
                        onMount={handleEditorDidMount}
                        theme="vs-light"
                        options={{
                            minimap: { enabled: false },
                            scrollBeyondLastLine: false,
                            fontSize: 12,
                            wordWrap: 'on',
                            automaticLayout: true,
                            tabSize: 2,
                            insertSpaces: true,
                            folding: true,
                            lineNumbers: 'on',
                            glyphMargin: true,
                            stickyScroll: {
                                enabled: false,
                            },
                            scrollbar: {
                                verticalScrollbarSize: 8,
                                horizontalScrollbarSize: 8
                            }
                        }}
                    />
                )}
            </div>
        </div>
    );
});

YamlEditor.displayName = 'YamlEditor';

export default YamlEditor;
