import { useMemo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../store.js';
import AssetServerTypeahead from './AssetServerTypeahead.jsx';
import { mergeAssetServer } from '../../lib/mergeAssetServer.js';
import { serverForApiVersion } from '../../lib/forApiVersion.js';
import { applyServerDefaults } from '../../lib/applyServerDefaults.js';
import { fetchServerDefaults } from '../../lib/serverAssetsApi.js';
import { isSafeKey } from '../../utils/safeProperty.js';
import { Combobox, Tooltip } from '../ui/index.js';
import ValidatedInput from '../ui/ValidatedInput.jsx';
import ValidatedCombobox from '../ui/ValidatedCombobox.jsx';
import CustomPropertiesEditor from '../ui/CustomPropertiesEditor.jsx';
import { StableIdAdvancedSection } from '../ui/StableIdField.jsx';
import QuestionMarkCircleIcon from '../ui/icons/QuestionMarkCircleIcon.jsx';
import serverIcons from '../../assets/server-icons/serverIcons.jsx';
import RolesList from '../features/RolesList.jsx';
import {useShallow} from "zustand/react/shallow";
import { convertEnumToOptions, useCustomization, useIsPropertyHidden, useStandardPropertyOverride } from '../../hooks/useCustomization.js';
import { CustomSections, UngroupedCustomProperties } from '../ui/CustomSection.jsx';
import SchemaDrivenServerFields from './SchemaDrivenServerFields.jsx';
import { parsePortInput } from '../../lib/serverTypeFields.js';
import { getSchemaEnumValues } from '../../lib/schemaEnumExtractor.js';
import { useDocumentSupportsSchemaVersion } from '../../hooks/useSchemaCapability.js';
import { asList, asText } from '../../utils/lenientValues.js';


const typeOptions = [
    { id: 'api', name: 'api' },
    { id: 'athena', name: 'athena' },
    { id: 'azure', name: 'azure' },
    { id: 'bigquery', name: 'bigquery' },
    { id: 'clickhouse', name: 'clickhouse' },
    { id: 'cloudsql', name: 'cloudsql' },
    { id: 'custom', name: 'custom' },
    { id: 'databricks', name: 'databricks' },
    { id: 'db2', name: 'db2' },
    { id: 'denodo', name: 'denodo' },
    { id: 'dremio', name: 'dremio' },
    { id: 'duckdb', name: 'duckdb' },
    { id: 'glue', name: 'glue' },
    { id: 'hive', name: 'hive' },
    { id: 'impala', name: 'impala' },
    { id: 'informix', name: 'informix' },
    { id: 'kafka', name: 'kafka' },
    { id: 'kinesis', name: 'kinesis' },
    { id: 'local', name: 'local' },
    { id: 'mysql', name: 'mysql' },
    { id: 'oracle', name: 'oracle' },
    { id: 'postgres', name: 'postgres' },
    { id: 'postgresql', name: 'postgresql' },
    { id: 'presto', name: 'presto' },
    { id: 'pubsub', name: 'pubsub' },
    { id: 'redshift', name: 'redshift' },
    { id: 's3', name: 's3' },
    { id: 'sftp', name: 'sftp' },
    { id: 'snowflake', name: 'snowflake' },
    { id: 'sqlserver', name: 'sqlserver' },
    { id: 'synapse', name: 'synapse' },
    { id: 'trino', name: 'trino' },
    { id: 'vertica', name: 'vertica' },
    { id: 'zen', name: 'zen' }
];

// Server types with a hand-written form below; any other type renders entirely from the schema.
const HANDWRITTEN_SERVER_TYPES = new Set(typeOptions.map((option) => option.id));
// Fields newer ODCS schemas add to hand-written types (3.2.0: encoding, Athena's workgroup);
// rendered from the schema so they appear without duplicating the curated inputs.
const SCHEMA_ONLY_SERVER_FIELDS = ['encoding', 'workgroup'];

const ServerEditor = ({ serverIndex }) => {
	const { t } = useTranslation();
	const servers = asList(useEditorStore(useShallow((state) => state.getValue('servers'))));
	const setValue = useEditorStore(useShallow((state) => state.setValue))
	const yamlParts = useEditorStore((state) => state.yamlParts);
	const schemaData = useEditorStore((state) => state.schemaData);
	const apiVersion = useEditorStore((state) => state.getValue('apiVersion'));
	const assetServersUrl = useEditorStore((state) => state.editorConfig?.assets?.serversUrl);
	const serverDefaultsUrl = useEditorStore((state) => state.editorConfig?.assets?.serverDefaultsUrl);
	const [showAssetTypeahead, setShowAssetTypeahead] = useState(false);
	const closeAssetTypeahead = useCallback(() => setShowAssetTypeahead(false), []);

  // Get customization config for servers level
  const { customProperties: customPropertyConfigs, customSections } = useCustomization('servers');

  // Check hidden status for standard properties
  const isServerHidden = useIsPropertyHidden('servers', 'server');
  const isTypeHidden = useIsPropertyHidden('servers', 'type');
  const isEnvironmentHidden = useIsPropertyHidden('servers', 'environment');
  const isDescriptionHidden = useIsPropertyHidden('servers', 'description');

  // Get overrides for standard properties
  const serverOverride = useStandardPropertyOverride('servers', 'server');
  const typeOverride = useStandardPropertyOverride('servers', 'type');
  const environmentOverride = useStandardPropertyOverride('servers', 'environment');

  // Convert array format to object lookup for UI components
  const customPropertiesLookup = useMemo(() => {
    const cp = servers?.[serverIndex]?.customProperties;
    if (!Array.isArray(cp)) return cp || {};
    return cp.reduce((acc, item) => {
      if (item?.property !== undefined && isSafeKey(item.property)) {
        acc[item.property] = item.value;
      }
      return acc;
    }, {});
  }, [servers, serverIndex]);

  // Build context for condition evaluation
  const serverContext = useMemo(() => {
    const currentServer = servers?.[serverIndex] || {};
    return {
      server: currentServer.server,
      type: currentServer.type,
      environment: currentServer.environment,
      description: currentServer.description,
      ...customPropertiesLookup,
    };
  }, [servers, serverIndex, customPropertiesLookup]);

  // Handle custom property changes - stores as array format per ODCS standard
  const updateCustomProperty = useCallback((propName, value) => {
    const currentServer = servers?.[serverIndex] || {};
    // Convert object format to array format if needed
    let currentArray;
    const cp = currentServer.customProperties;
    if (Array.isArray(cp)) {
      currentArray = cp;
    } else if (cp && typeof cp === 'object') {
      currentArray = Object.entries(cp).map(([k, v]) => ({ property: k, value: v }));
    } else {
      currentArray = [];
    }

    let newCustomProps;
    if (value === undefined) {
      const updated = currentArray.filter(item => item.property !== propName);
      newCustomProps = updated.length > 0 ? updated : undefined;
    } else {
      const existingIndex = currentArray.findIndex(item => item.property === propName);
      if (existingIndex >= 0) {
        const updated = [...currentArray];
        updated[existingIndex] = { property: propName, value };
        newCustomProps = updated;
      } else {
        newCustomProps = [...currentArray, { property: propName, value }];
      }
    }

    const updatedServers = [...servers];
    updatedServers[serverIndex] = {
      ...currentServer,
      customProperties: newCustomProps
    };
    setValue('servers', updatedServers);
  }, [servers, serverIndex, setValue]);


  const defaultEnvironmentOptions = [
    { id: 'prod', name: 'prod' },
    { id: 'preprod', name: 'preprod' },
    { id: 'dev', name: 'dev' },
    { id: 'uat', name: 'uat' }
  ];

  const documentSupportsSchema = useDocumentSupportsSchemaVersion();

  // Server types come from the active schema when it defines them (ODCS 3.2.0 adds ten) and the
  // document's apiVersion is on the schema's version. The whole list is sorted alphabetically,
  // so a type sits where the reader expects it rather than schema-only types landing in a block
  // at the bottom.
  const schemaTypeOptions = useMemo(() => {
    const schemaTypes = documentSupportsSchema ? getSchemaEnumValues(schemaData, 'type', 'server') : null;
    if (!schemaTypes || schemaTypes.length === 0) return typeOptions;
    const known = new Set(typeOptions.map((option) => option.id));
    return [
      ...typeOptions.filter((option) => schemaTypes.includes(option.id)),
      ...schemaTypes.filter((type) => !known.has(type)).map((type) => ({ id: type, name: type })),
    ].sort((a, b) => a.name.localeCompare(b.name));
  }, [schemaData, documentSupportsSchema]);

  // Apply type override
  const effectiveTypeOptions = useMemo(() => {
    if (typeOverride?.enum) {
      return convertEnumToOptions(typeOverride.enum);
    }
    return schemaTypeOptions;
  }, [typeOverride, schemaTypeOptions]);

  // Apply environment override
  const environmentOptions = useMemo(() => {
    if (environmentOverride?.enum) {
      return convertEnumToOptions(environmentOverride.enum);
    }
    return defaultEnvironmentOptions;
  }, [environmentOverride]);

  // Update a specific field of the server
  const updateServer = (field, value) => {
    try {
      if (!servers || !servers[serverIndex]) {
        return;
      }
			const updatedServers = [...servers]

      // If type is being changed, preserve server-level properties and reset type-specific fields
      if (field === 'type') {
        const currentServer = servers[serverIndex];

        // Server-level properties to preserve (common to all server types)
        const serverLevelProps = {
          id: currentServer.id,
          server: currentServer.server,
          environment: currentServer.environment,
          description: currentServer.description,
          roles: currentServer.roles,
          type: value || undefined
        };

        // Remove undefined values
        Object.keys(serverLevelProps).forEach(key => {
          if (serverLevelProps[key] === undefined) {
            delete serverLevelProps[key];
          }
        });

        updatedServers[serverIndex] = serverLevelProps;
      } else {
        updatedServers[serverIndex] = {
          ...servers[serverIndex],
          [field]: value || undefined
        };
      }

			setValue('servers', updatedServers);
      if (field === 'type' && value && serverDefaultsUrl) {
        fillServerDefaults(value);
      }
    } catch (error) {
      console.error('Error updating server:', error);
    }
  };

  // Fill the empty fields of a server whose type was just picked with what the host knows for that
  // type. The answer arrives later, so it applies to the servers as they are then, and only while
  // this server still has that type.
  const fillServerDefaults = async (type) => {
    try {
      const defaults = await fetchServerDefaults(serverDefaultsUrl, type);
      if (Object.keys(defaults).length === 0) return;
      const latestServers = useEditorStore.getState().getValue('servers');
      const latestServer = latestServers?.[serverIndex];
      if (!latestServer || latestServer.type !== type) return;
      const updatedServers = [...latestServers];
      updatedServers[serverIndex] = applyServerDefaults(latestServer, defaults);
      setValue('servers', updatedServers);
    } catch (error) {
      console.error('Error fetching server defaults:', error);
    }
  };

  // Fill the server from an asset catalog suggestion (see mergeAssetServer)
  const applyAssetServer = (suggestion) => {
    const currentServer = servers?.[serverIndex];
    if (!currentServer || !suggestion?.server) return;
    const updatedServers = [...servers];
    updatedServers[serverIndex] = mergeAssetServer(currentServer, serverForApiVersion(suggestion.server, apiVersion));
    setValue('servers', updatedServers);
  };

  // Remove the server
  const removeServer = () => {
    try {
      if (!servers || !servers[serverIndex]) {
        return;
      }

      servers.splice(serverIndex, 1);

      if (servers.length === 0) {
				setValue('servers', null);
      } else {
				setValue('servers', servers);
			}

    } catch (error) {
      console.error('Error removing server:', error);
    }
  };

  if (!servers[serverIndex]) {
    return (
      <div className="h-full flex flex-col bg-white">
        <div className="flex-1 overflow-y-auto p-4">
          <div className="text-center py-6 text-gray-500">
            <p className="text-xs">{t('server.notFound.title', { index: serverIndex })}</p>
            <p className="text-xs mt-1">{t('server.notFound.description')}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-white">
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          <div className="relative">
            <h3 className="text-base font-semibold leading-6 text-gray-900">
              {asText(servers[serverIndex].server) || t('server.fallbackName', { number: serverIndex + 1 })}
            </h3>
            <p className="mt-1 text-xs leading-4 text-gray-500 mb-4">{t('server.description')}</p>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(t('server.confirm.remove'))) {
                  removeServer();
                }
              }}
              className="absolute top-0 right-0 p-1 text-gray-400 cursor-pointer border border-gray-300 rounded hover:text-red-400 hover:border-red-400 transition-colors"
              title={t('server.remove')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {!isServerHidden && (
                  // relative: the asset search overlay anchors below this row
                  <div className="relative flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                  <ValidatedInput
                    name="server"
                    label={serverOverride?.title || t('server.field.server.label')}
                    value={servers[serverIndex].server || ''}
                    onChange={(e) => updateServer('server', e.target.value)}
                    required={serverOverride?.required ?? true}
                    tooltip={serverOverride?.description || undefined}
                    placeholder={serverOverride?.placeholder || "production-server"}
                    pattern={serverOverride?.pattern}
                    patternMessage={serverOverride?.patternMessage}
                    minLength={serverOverride?.minLength}
                    maxLength={serverOverride?.maxLength}
                    validationKey={`servers.${serverIndex}.server`}
                    validationSection="Servers"
                  />
                  </div>
                  {assetServersUrl && (
                    // mt-5 lines the button up with the input below the label
                    <div className="mt-5 flex-shrink-0">
                    <Tooltip className="flex" content={t('server.fromAssets.tooltip')}>
                    <button
                      type="button"
                      onClick={() => setShowAssetTypeahead((shown) => !shown)}
                      aria-expanded={showAssetTypeahead}
                      data-asset-typeahead-toggle
                      className={`flex rounded-md p-1.5 ring-1 ring-inset transition-colors ${showAssetTypeahead ? 'ring-indigo-600 text-indigo-600 bg-indigo-50' : 'ring-gray-300 text-gray-500 hover:text-indigo-600 hover:ring-indigo-400'}`}
                    >
                      <span className="sr-only">{t('server.fromAssets.open')}</span>
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <ellipse cx="10" cy="5" rx="7" ry="3" />
                        <path d="M3 5v6c0 1.66 3.13 3 7 3" />
                        <path d="M3 11v6c0 1.66 3.13 3 7 3" />
                        <circle cx="17.5" cy="16.5" r="3" />
                        <path d="m21 20-1.4-1.4" />
                      </svg>
                    </button>
                    </Tooltip>
                    </div>
                  )}
                  {assetServersUrl && showAssetTypeahead && (
                    <AssetServerTypeahead
                      url={assetServersUrl}
                      onSelect={applyAssetServer}
                      onClose={closeAssetTypeahead}
                    />
                  )}
                  </div>
                )}
                {!isEnvironmentHidden && (
                  <div>
                    <Combobox
                      label={
                        <div className="flex items-center gap-1">
                          <span>{environmentOverride?.title || t('server.field.environment.label')}</span>
                          <Tooltip content={t('server.field.environment.tooltip')}>
                            <QuestionMarkCircleIcon />
                          </Tooltip>
                        </div>
                      }
                      options={environmentOptions}
                      value={servers[serverIndex].environment || ''}
                      onChange={(selectedValue) => updateServer('environment', selectedValue || '')}
                      placeholder={environmentOverride?.placeholder || t('server.field.environment.placeholder')}
                      acceptAnyInput={true}
                    />
                  </div>
                )}
                {!isDescriptionHidden && (
                  <div className="sm:col-span-2">
                    <div className="flex items-center gap-1 mb-1">
                      <label className="block text-xs font-medium leading-4 text-gray-900">
                        {t('server.field.description.label')}
                      </label>
                      <Tooltip content={t('server.field.description.tooltip')}>
                        <QuestionMarkCircleIcon />
                      </Tooltip>
                    </div>
                    <textarea
                      rows={2}
                      value={servers[serverIndex].description || ''}
                      onChange={(e) => updateServer('description', e.target.value)}
                      className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                      placeholder={t('server.field.description.placeholder')}
                    />
                  </div>
                )}
                {!isTypeHidden && (
                  <div className="sm:col-span-2">
                    <ValidatedCombobox
                      label={typeOverride?.title || t('server.field.type.label')}
                      tooltip={typeOverride?.description || t('server.field.type.tooltip')}
                      required={typeOverride?.required ?? true}
                      options={effectiveTypeOptions}
                      value={servers[serverIndex].type || ''}
                      onChange={(selectedValue) => updateServer('type', selectedValue || '')}
                      placeholder={typeOverride?.placeholder || t('server.field.type.placeholder')}
                      acceptAnyInput={!typeOverride?.enum}
                      validationKey={`servers.${serverIndex}.type`}
                      validationSection="Servers"
                      renderSelectedIcon={(value) => {
                        const IconComponent = serverIcons[value];
                        return IconComponent ? (
                          <div className="flex items-center justify-center w-5 h-5">
                            <IconComponent />
                          </div>
                        ) : null;
                      }}
                      renderOption={(option) => {
                        const IconComponent = serverIcons[option.id];
                        return (
                          <div className="flex items-center gap-2">
                            {IconComponent && (
                              <div className="flex items-center justify-center w-5 h-5 flex-shrink-0">
                                <IconComponent />
                              </div>
                            )}
                            <span className="block truncate">{option.name}</span>
                          </div>
                        );
                      }}
                    />
                  </div>
                )}

                {/* Type-specific fields */}
                {servers[serverIndex].type === 'bigquery' && (
                  <>
                    <div>
                      <ValidatedInput
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
														{t('server.field.project.label')}
													</label>
												}
												required={true}
                        type="text"
                        value={servers[serverIndex].project || ''}
                        onChange={(e) => updateServer('project', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="my-project"
                        validationKey={`servers.${serverIndex}.project`}
                        validationSection="Servers"
                      />
                    </div>
                    <div>
                      <ValidatedInput
												required={true}
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
														{t('server.field.dataset.label')}
													</label>
												}
                        type="text"
                        value={servers[serverIndex].dataset || ''}
                        onChange={(e) => updateServer('dataset', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="my_dataset"
                        validationKey={`servers.${serverIndex}.dataset`}
                        validationSection="Servers"
                      />
                    </div>
                  </>
                )}

                {servers[serverIndex].type === 'snowflake' && (
                  <>
                    <div>
                      <ValidatedInput
												required={true}
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
														{t('server.field.account.label')}
													</label>
												}
                        type="text"
                        value={servers[serverIndex].account || ''}
                        onChange={(e) => updateServer('account', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="account-name"
                        validationKey={`servers.${serverIndex}.account`}
                        validationSection="Servers"
                      />
                    </div>
                    <div>
                      <ValidatedInput
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
														{t('server.field.database.label')}
													</label>
												}
												required={true}
                        type="text"
                        value={servers[serverIndex].database || ''}
                        onChange={(e) => updateServer('database', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="MY_DATABASE"
                        validationKey={`servers.${serverIndex}.database`}
                        validationSection="Servers"
                      />
                    </div>
                    <div>
                      <ValidatedInput
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
														{t('server.field.schema.label')}
													</label>
												}
												required={true}
                        type="text"
                        value={servers[serverIndex].schema || ''}
                        onChange={(e) => updateServer('schema', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="MY_SCHEMA"
                        validationKey={`servers.${serverIndex}.schema`}
                        validationSection="Servers"
                      />
                    </div>
										<div>
											<ValidatedInput
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
													{t('server.field.host.label')}
													</label>
												}
												required={false}
												type="text"
												value={servers[serverIndex].host || ''}
												onChange={(e) => updateServer('host', e.target.value)}
												className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
												placeholder="YOUR_HOSTNAME"
												validationKey={`servers.${serverIndex}.host`}
												validationSection="Servers"
											/>
										</div>
										<div>
											<ValidatedInput
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
													{t('server.field.port.label')}
													</label>
												}
												required={false}
												type="text"
												value={servers[serverIndex].port || ''}
												onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
												className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
												placeholder="443"
												validationKey={`servers.${serverIndex}.port`}
												validationSection="Servers"
											/>
										</div>
										<div>
											<ValidatedInput
												label={
													<label className="block text-xs font-medium leading-4 text-gray-900">
													{t('server.field.warehouse.label')}
													</label>
												}
												required={false}
												type="text"
												value={servers[serverIndex].warehouse || ''}
												onChange={(e) => updateServer('warehouse', e.target.value)}
												className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
												placeholder="MY_WAREHOUSE"
												validationKey={`servers.${serverIndex}.warehouse`}
												validationSection="Servers"
											/>
										</div>

                  </>
                )}

                {(servers[serverIndex].type === 'postgres' || servers[serverIndex].type === 'postgresql') && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="5432"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="postgres"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="public"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 's3' && (
                  <>
                    <div className="sm:col-span-2">
                      <ValidatedInput
                        name="location"
                        label={t('server.field.location.label')}
                        value={servers[serverIndex].location || ''}
                        onChange={(e) => updateServer('location', e.target.value)}
                        required={true}
                        placeholder="s3://bucket-name/path"
                        validationKey={`servers.${serverIndex}.location`}
                        validationSection="Servers"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.format.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].format || ''}
                        onChange={(e) => updateServer('format', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="parquet"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.delimiter.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].delimiter || ''}
                        onChange={(e) => updateServer('delimiter', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder=","
                      />
                    </div>
                    <ValidatedInput
                      name="endpointUrl"
                      label={t('server.field.endpointUrl.label')}
                      value={servers[serverIndex].endpointUrl || ''}
                      onChange={(e) => updateServer('endpointUrl', e.target.value)}
                      placeholder="https://minio.example.com"
                      validationKey={`servers.${serverIndex}.endpointUrl`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'redshift' && (
                  <>
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="public"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.host.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].host || ''}
                        onChange={(e) => updateServer('host', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="cluster.region.redshift.amazonaws.com"
                      />
                    </div>
                    <ValidatedInput
                      name="account"
                      label={t('server.field.account.label')}
                      value={servers[serverIndex].account || ''}
                      onChange={(e) => updateServer('account', e.target.value)}
                      placeholder="123456789012"
                      validationKey={`servers.${serverIndex}.account`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="region"
                      label={t('server.field.region.label')}
                      value={servers[serverIndex].region || ''}
                      onChange={(e) => updateServer('region', e.target.value)}
                      placeholder="us-east-1"
                      validationKey={`servers.${serverIndex}.region`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'databricks' && (
                  <>
                    <ValidatedInput
                      name="catalog"
                      label={t('server.field.catalog.label')}
                      value={servers[serverIndex].catalog || ''}
                      onChange={(e) => updateServer('catalog', e.target.value)}
                      required={true}
                      placeholder="hive_metastore"
                      validationKey={`servers.${serverIndex}.catalog`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="default"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.host.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].host || ''}
                        onChange={(e) => updateServer('host', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="workspace.databricks.com"
                      />
                    </div>
                  </>
                )}

                {servers[serverIndex].type === 'azure' && (
                  <>
                    <ValidatedInput
                      name="location"
                      label={t('server.field.location.label')}
                      value={servers[serverIndex].location || ''}
                      onChange={(e) => updateServer('location', e.target.value)}
                      required={true}
                      placeholder="abfss://container@storage.dfs.core.windows.net/path"
                      validationKey={`servers.${serverIndex}.location`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="format"
                      label={t('server.field.format.label')}
                      value={servers[serverIndex].format || ''}
                      onChange={(e) => updateServer('format', e.target.value)}
                      required={true}
                      placeholder="parquet"
                      validationKey={`servers.${serverIndex}.format`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.delimiter.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].delimiter || ''}
                        onChange={(e) => updateServer('delimiter', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder=","
                      />
                    </div>
                  </>
                )}

                {servers[serverIndex].type === 'glue' && (
                  <>
                    <ValidatedInput
                      name="account"
                      label={t('server.field.account.label')}
                      value={servers[serverIndex].account || ''}
                      onChange={(e) => updateServer('account', e.target.value)}
                      required={true}
                      placeholder="123456789012"
                      validationKey={`servers.${serverIndex}.account`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="my_database"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.location.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].location || ''}
                        onChange={(e) => updateServer('location', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="s3://bucket-name/path"
                      />
                    </div>
                    <ValidatedInput
                      name="format"
                      label={t('server.field.format.label')}
                      value={servers[serverIndex].format || ''}
                      onChange={(e) => updateServer('format', e.target.value)}
                      placeholder="parquet"
                      validationKey={`servers.${serverIndex}.format`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'athena' && (
                  <>
                    <ValidatedInput
                      name="stagingDir"
                      label={t('server.field.stagingDir.label')}
                      value={servers[serverIndex].stagingDir || ''}
                      onChange={(e) => updateServer('stagingDir', e.target.value)}
                      required={true}
                      placeholder="s3://bucket/athena-results/"
                      validationKey={`servers.${serverIndex}.stagingDir`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="default"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.catalog.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].catalog || ''}
                        onChange={(e) => updateServer('catalog', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="AwsDataCatalog"
                      />
                    </div>
                    <ValidatedInput
                      name="regionName"
                      label={t('server.field.regionName.label')}
                      value={servers[serverIndex].regionName || ''}
                      onChange={(e) => updateServer('regionName', e.target.value)}
                      placeholder="eu-west-1"
                      validationKey={`servers.${serverIndex}.regionName`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'kafka' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="broker:9092"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.format.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].format || ''}
                        onChange={(e) => updateServer('format', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="json"
                      />
                    </div>
                  </>
                )}

                {servers[serverIndex].type === 'synapse' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="workspace.sql.azuresynapse.net"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="1433"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'api' && (
                  <>
                    <div className="sm:col-span-2">
                      <ValidatedInput
                        name="location"
                        label={t('server.field.location.label')}
                        value={servers[serverIndex].location || ''}
                        onChange={(e) => updateServer('location', e.target.value)}
                        required={true}
                        placeholder="https://api.example.com/v1"
                        validationKey={`servers.${serverIndex}.location`}
                        validationSection="Servers"
                      />
                    </div>
                  </>
                )}

                {servers[serverIndex].type === 'clickhouse' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="9000"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="default"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'cloudsql' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="3306"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="public"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'db2' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="50000"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      placeholder="myschema"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'denodo' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="9999"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'dremio' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="31010"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      placeholder="myschema"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'duckdb' && (
                  <>
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="/path/to/database.duckdb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      placeholder="myschema"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'informix' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      placeholder="9088"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'kinesis' && (
                  <>
                    {/* ODCS has no stream here: shown only so that an existing one can be cleared */}
                    {servers[serverIndex].stream && (
                      <div>
                        <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                          {t('server.field.stream.label')}
                        </label>
                        <input
                          type="text"
                          value={servers[serverIndex].stream || ''}
                          onChange={(e) => updateServer('stream', e.target.value)}
                          className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                          placeholder="my-stream"
                        />
                      </div>
                    )}
                    <ValidatedInput
                      name="format"
                      label={t('server.field.format.label')}
                      value={servers[serverIndex].format || ''}
                      onChange={(e) => updateServer('format', e.target.value)}
                      placeholder="json"
                      validationKey={`servers.${serverIndex}.format`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="region"
                      label={t('server.field.region.label')}
                      value={servers[serverIndex].region || ''}
                      onChange={(e) => updateServer('region', e.target.value)}
                      placeholder="eu-west-1"
                      validationKey={`servers.${serverIndex}.region`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'local' && (
                  <>
                    <ValidatedInput
                      name="path"
                      label={t('server.field.path.label')}
                      value={servers[serverIndex].path || ''}
                      onChange={(e) => updateServer('path', e.target.value)}
                      required={true}
                      placeholder="/path/to/data"
                      validationKey={`servers.${serverIndex}.path`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="format"
                      label={t('server.field.format.label')}
                      value={servers[serverIndex].format || ''}
                      onChange={(e) => updateServer('format', e.target.value)}
                      required={true}
                      placeholder="csv"
                      validationKey={`servers.${serverIndex}.format`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'mysql' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="3306"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'oracle' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="1521"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="serviceName"
                      label={t('server.field.serviceName.label')}
                      value={servers[serverIndex].serviceName || ''}
                      onChange={(e) => updateServer('serviceName', e.target.value)}
                      required={true}
                      placeholder="ORCL"
                      validationKey={`servers.${serverIndex}.serviceName`}
                      validationSection="Servers"
                    />
                  </>
                )}


                {servers[serverIndex].type === 'presto' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="catalog"
                      label={t('server.field.catalog.label')}
                      value={servers[serverIndex].catalog || ''}
                      onChange={(e) => updateServer('catalog', e.target.value)}
                      placeholder="postgres"
                      validationKey={`servers.${serverIndex}.catalog`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      placeholder="public"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'pubsub' && (
                  <>
                    <ValidatedInput
                      name="project"
                      label={t('server.field.project.label')}
                      value={servers[serverIndex].project || ''}
                      onChange={(e) => updateServer('project', e.target.value)}
                      required={true}
                      placeholder="my-project"
                      validationKey={`servers.${serverIndex}.project`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'sftp' && (
                  <>
                    <div className="sm:col-span-2">
                      <ValidatedInput
                        name="location"
                        label={t('server.field.location.label')}
                        value={servers[serverIndex].location || ''}
                        onChange={(e) => updateServer('location', e.target.value)}
                        required={true}
                        placeholder="sftp://host/path/to/file"
                        validationKey={`servers.${serverIndex}.location`}
                        validationSection="Servers"
                      />
                    </div>
                    <ValidatedInput
                      name="format"
                      label={t('server.field.format.label')}
                      value={servers[serverIndex].format || ''}
                      onChange={(e) => updateServer('format', e.target.value)}
                      placeholder="parquet"
                      validationKey={`servers.${serverIndex}.format`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="delimiter"
                      label={t('server.field.delimiter.label')}
                      value={servers[serverIndex].delimiter || ''}
                      onChange={(e) => updateServer('delimiter', e.target.value)}
                      placeholder="new_line"
                      validationKey={`servers.${serverIndex}.delimiter`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'trino' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="8080"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="catalog"
                      label={t('server.field.catalog.label')}
                      value={servers[serverIndex].catalog || ''}
                      onChange={(e) => updateServer('catalog', e.target.value)}
                      required={true}
                      placeholder="hive"
                      validationKey={`servers.${serverIndex}.catalog`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="default"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'vertica' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="port"
                      label={t('server.field.port.label')}
                      type="text"
                      value={servers[serverIndex].port || ''}
                      onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                      required={true}
                      placeholder="5433"
                      validationKey={`servers.${serverIndex}.port`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="public"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'gcs' && (
                  <>
                    <div className="sm:col-span-2">
                      <ValidatedInput
                        name="location"
                        label={t('server.field.location.label')}
                        value={servers[serverIndex].location || ''}
                        onChange={(e) => updateServer('location', e.target.value)}
                        required={true}
                        placeholder="gs://bucket-name/path"
                        validationKey={`servers.${serverIndex}.location`}
                        validationSection="Servers"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.format.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].format || ''}
                        onChange={(e) => updateServer('format', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="parquet"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.delimiter.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].delimiter || ''}
                        onChange={(e) => updateServer('delimiter', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder=","
                      />
                    </div>
                  </>
                )}

                {servers[serverIndex].type === 'hive' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.port.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].port || ''}
                        onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="10000"
                      />
                    </div>
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="default"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'impala' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.port.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].port || ''}
                        onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="21050"
                      />
                    </div>
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="default"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'sqlserver' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.port.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].port || ''}
                        onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="1433"
                      />
                    </div>
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                    <ValidatedInput
                      name="schema"
                      label={t('server.field.schema.label')}
                      value={servers[serverIndex].schema || ''}
                      onChange={(e) => updateServer('schema', e.target.value)}
                      required={true}
                      placeholder="dbo"
                      validationKey={`servers.${serverIndex}.schema`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'zen' && (
                  <>
                    <ValidatedInput
                      name="host"
                      label={t('server.field.host.label')}
                      value={servers[serverIndex].host || ''}
                      onChange={(e) => updateServer('host', e.target.value)}
                      required={true}
                      placeholder="localhost"
                      validationKey={`servers.${serverIndex}.host`}
                      validationSection="Servers"
                    />
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.port.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].port || ''}
                        onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="50000"
                      />
                    </div>
                    <ValidatedInput
                      name="database"
                      label={t('server.field.database.label')}
                      value={servers[serverIndex].database || ''}
                      onChange={(e) => updateServer('database', e.target.value)}
                      required={true}
                      placeholder="mydb"
                      validationKey={`servers.${serverIndex}.database`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {servers[serverIndex].type === 'custom' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.host.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].host || ''}
                        onChange={(e) => updateServer('host', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="hostname or IP"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.port.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].port || ''}
                        onChange={(e) => updateServer('port', parsePortInput(e.target.value))}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="port number"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.account.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].account || ''}
                        onChange={(e) => updateServer('account', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="account name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.project.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].project || ''}
                        onChange={(e) => updateServer('project', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="project name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.database.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].database || ''}
                        onChange={(e) => updateServer('database', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="database name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.dataset.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].dataset || ''}
                        onChange={(e) => updateServer('dataset', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="dataset name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.catalog.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].catalog || ''}
                        onChange={(e) => updateServer('catalog', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="catalog name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.schema.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].schema || ''}
                        onChange={(e) => updateServer('schema', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="schema name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.warehouse.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].warehouse || ''}
                        onChange={(e) => updateServer('warehouse', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="warehouse or cluster name"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.serviceName.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].serviceName || ''}
                        onChange={(e) => updateServer('serviceName', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="service name"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.location.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].location || ''}
                        onChange={(e) => updateServer('location', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="https://example.com/data or s3://bucket/path"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.endpointUrl.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].endpointUrl || ''}
                        onChange={(e) => updateServer('endpointUrl', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="https://api.example.com"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.path.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].path || ''}
                        onChange={(e) => updateServer('path', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="/path/to/data"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.stagingDir.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].stagingDir || ''}
                        onChange={(e) => updateServer('stagingDir', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="staging directory"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.format.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].format || ''}
                        onChange={(e) => updateServer('format', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="parquet, json, csv"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.delimiter.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].delimiter || ''}
                        onChange={(e) => updateServer('delimiter', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="delimiter character"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.region.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].region || ''}
                        onChange={(e) => updateServer('region', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="cloud region"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium leading-4 text-gray-900 mb-1">
                        {t('server.field.regionName.label')}
                      </label>
                      <input
                        type="text"
                        value={servers[serverIndex].regionName || ''}
                        onChange={(e) => updateServer('regionName', e.target.value)}
                        className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                        placeholder="region name"
                      />
                    </div>
                    <ValidatedInput
                      name="stream"
                      label={t('server.field.stream.label')}
                      value={servers[serverIndex].stream || ''}
                      onChange={(e) => updateServer('stream', e.target.value)}
                      placeholder="my-stream"
                      validationKey={`servers.${serverIndex}.stream`}
                      validationSection="Servers"
                    />
                  </>
                )}

                {/* Fields the active schema defines beyond the hand-written forms (ODCS 3.2.0+) */}
                <SchemaDrivenServerFields
                  serverType={servers[serverIndex].type}
                  server={servers[serverIndex]}
                  updateServer={updateServer}
                  only={!servers[serverIndex].type || HANDWRITTEN_SERVER_TYPES.has(servers[serverIndex].type) ? SCHEMA_ONLY_SERVER_FIELDS : null}
                />

                {/* Roles */}
                <div className="sm:col-span-2">
                  <RolesList
                    roles={servers[serverIndex].roles || []}
                    onUpdate={(roles) => updateServer('roles', roles.length > 0 ? roles : undefined)}
                    serverName={asText(servers[serverIndex].server)}
                  />
                </div>

                {/* Custom Sections from Customization */}
                <div className="sm:col-span-2">
                  <CustomSections
                    customSections={customSections}
                    customProperties={customPropertyConfigs}
                    values={customPropertiesLookup}
                    onPropertyChange={updateCustomProperty}
                    context={serverContext}
                    yamlParts={yamlParts}
                    validationKeyPrefix={`servers.${serverIndex}`}
                    validationSection="Servers"
                  />
                </div>

                {/* Ungrouped Custom Properties */}
                <div className="sm:col-span-2">
                  <UngroupedCustomProperties
                    customProperties={customPropertyConfigs}
                    customSections={customSections}
                    values={customPropertiesLookup}
                    onPropertyChange={updateCustomProperty}
                    context={serverContext}
                    yamlParts={yamlParts}
                    validationKeyPrefix={`servers.${serverIndex}`}
                    validationSection="Servers"
                  />
                </div>

                {/* Custom Properties (raw key-value editor) */}
                <div className="sm:col-span-2">
                  <CustomPropertiesEditor
                    value={servers[serverIndex].customProperties || []}
                    onChange={(customProperties) => updateServer('customProperties', customProperties)}
                    showDescription={true}
                    managedProperties={customPropertyConfigs.map(c => c.property)}
                  />
                </div>

                {/* Advanced: stable id */}
                <StableIdAdvancedSection
                  className="sm:col-span-2"
                  name={`server-id-${serverIndex}`}
                  definition="Server"
                  customizationLevel="servers"
                  value={servers[serverIndex].id}
                  onChange={(id) => updateServer('id', id)}
                  siblingIds={servers.filter((_, i) => i !== serverIndex).map((s) => s?.id).filter(Boolean)}
                />
              </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ServerEditor;
