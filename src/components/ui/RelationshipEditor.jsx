import { useState, useMemo, useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../store.js';
import Combobox from './Combobox.jsx';
import CustomPropertiesEditor from './CustomPropertiesEditor.jsx';
import { StableIdAdvancedSection } from './StableIdField.jsx';
import LinkIcon from './icons/LinkIcon.jsx';
import ChevronRightIcon from './icons/ChevronRightIcon.jsx';
import { parseYaml } from '../../utils/yaml.js';
import { isExternalReference, isFullyQualifiedReference, resolveReference } from '../../lib/relationshipReferences.js';
import { asList, asObject, asText } from '../../utils/lenientValues.js';

/**
 * RelationshipEditor component for editing relationships between schemas/properties
 * Provides autocomplete suggestions based on available schemas and properties
 *
 * @param {Array} value - Array of relationship objects
 * @param {Function} onChange - Callback when array changes
 * @param {Array} relationshipTypeOptions - Suggested relationship types (any other string can be typed)
 * @param {boolean} showFrom - Whether to show the 'from' field (required for schema-level, hidden for property-level)
 */
// Returns true if `item.to` matches the given reference string (handles
// composite keys where `to` is an array).
const relationshipMatchesTo = (item, focusTo) => {
  if (!focusTo || !item) return false;
  if (Array.isArray(item.to)) return item.to.includes(focusTo);
  return item.to === focusTo;
};

/**
 * Hook that returns the `schema` array parsed from the current YAML.
 */
const useContractSchemas = () => {
  const yaml = useEditorStore((state) => state.yaml);
  return useMemo(() => {
    if (!yaml?.trim()) return [];
    try {
      const schemas = parseYaml(yaml)?.schema;
      return Array.isArray(schemas) ? schemas : [];
    } catch {
      return [];
    }
  }, [yaml]);
};

/**
 * Hook that returns schema.property suggestions parsed from the current
 * YAML. Shared by RelationshipEditor and the dedicated RelationshipDrawer.
 */
export const useSchemaPropertySuggestions = () => {
  const schemas = useContractSchemas();
  return useMemo(() => {
    const suggestions = [];

    schemas.forEach((schema) => {
      if (!schema?.name) return;

      // Add property-level suggestions only (schema.property format)
      if (schema.properties && Array.isArray(schema.properties)) {
        schema.properties.forEach((prop) => {
          if (prop?.name) {
            const fullPath = `${schema.name}.${prop.name}`;
            suggestions.push({
              id: fullPath,
              name: fullPath,
              label: fullPath,
              schemaName: schema.name,
              propertyName: prop.name
            });
          }
        });
      }
    });

    return suggestions;
  }, [schemas]);
};

const RelationshipEditor = ({ value: givenValue, onChange, relationshipTypeOptions = ['foreignKey'], showFrom = false, focusTo = null, focusNonce = null }) => {
  const { t } = useTranslation();
  const schemaPropertySuggestions = useSchemaPropertySuggestions();
  const value = asList(givenValue);

  const handleAdd = () => {
    const newRelationship = { type: 'foreignKey', to: '' };
    if (showFrom) {
      newRelationship.from = '';
    }
    onChange([...value, newRelationship]);
  };

  const handleRemove = (index) => {
    const updatedArray = value.filter((_, i) => i !== index);
    onChange(updatedArray.length > 0 ? updatedArray : undefined);
  };

  const handleUpdate = (index, fieldName, fieldValue) => {
    const updatedArray = [...value];
    // Support updating multiple fields at once if fieldName is an object
    if (typeof fieldName === 'object') {
      updatedArray[index] = { ...asObject(updatedArray[index]), ...fieldName };
    } else {
      updatedArray[index] = { ...asObject(updatedArray[index]), [fieldName]: fieldValue };
    }
    onChange(updatedArray);
  };

  return (
    <div className="space-y-2">
      {/* Header with label and add button */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-gray-700">{t('relationship.heading')}</label>
        <button
          type="button"
          onClick={handleAdd}
          className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
        >
          + {t('relationship.add')}
        </button>
      </div>

      {/* Existing relationships */}
      {value.map((item, index) => (
        <RelationshipCard
          key={index}
          item={asObject(item)}
          index={index}
          relationshipTypeOptions={relationshipTypeOptions}
          schemaPropertySuggestions={schemaPropertySuggestions}
          validPaths={schemaPropertySuggestions.map(s => s.name)}
          showFrom={showFrom}
          onUpdate={handleUpdate}
          onRemove={handleRemove}
          siblingIds={value.filter((_, i) => i !== index).map((r) => r?.id).filter(Boolean)}
          isFocusMatch={relationshipMatchesTo(asObject(item), focusTo)}
          focusNonce={focusNonce}
        />
      ))}
    </div>
  );
};

export const RelationshipCard = ({ item, index, relationshipTypeOptions, schemaPropertySuggestions, validPaths, showFrom, onUpdate, onRemove, siblingIds = [], isFocusMatch = false, focusNonce = null, defaultExpanded = null }) => {
  const { t } = useTranslation();
  const typeOptionsListId = useId();
  const [isExpanded, setIsExpanded] = useState(
    defaultExpanded !== null
      ? defaultExpanded
      : (!item.to || (Array.isArray(item.to) && item.to.length === 0))
  );

  // When this card is the focus match (e.g. user clicked its relationship
  // edge in the diagram), flash a highlight ring. We do NOT auto-expand,
  // scroll, or transfer keyboard focus — only a visual highlight.
  const [focusHighlight, setFocusHighlight] = useState(false);
  useEffect(() => {
    if (!isFocusMatch || !focusNonce) return;
    setFocusHighlight(true);
    const timeoutId = setTimeout(() => setFocusHighlight(false), 1500);
    return () => clearTimeout(timeoutId);
  }, [isFocusMatch, focusNonce]);

  const inputClasses = "w-full rounded border border-gray-300 bg-white px-2 py-1 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-xs";

  const schemas = useContractSchemas();

  // Check if a path is valid: a schema.property suggestion, or a fully qualified
  // reference that resolves to a property (references into other contracts can't be checked)
  const isValidPath = (path) => {
    if (!path) return true; // Empty is valid (not yet filled)
    if (typeof path !== 'string') return false;
    if (path.trim() === '') return true;
    if (validPaths.includes(path)) return true;
    if (!isFullyQualifiedReference(path)) return false;
    if (isExternalReference(path)) return true;
    const target = resolveReference(path, schemas);
    return target !== null && target.propertyIndex !== -1;
  };

  // Helper to check if from/to are arrays (composite key)
  const isComposite = Array.isArray(item.from) || Array.isArray(item.to);

  // Normalize from/to to arrays for internal handling
  const getFromArray = () => {
    if (!item.from) return [''];
    if (Array.isArray(item.from)) return item.from.length > 0 ? item.from : [''];
    return [item.from];
  };

  const getToArray = () => {
    if (!item.to) return [''];
    if (Array.isArray(item.to)) return item.to.length > 0 ? item.to : [''];
    return [item.to];
  };

  // Update a specific pair in the from/to arrays
  const updatePair = (pairIndex, field, value) => {
    const fromArr = [...getFromArray()];
    const toArr = [...getToArray()];

    if (field === 'from') {
      fromArr[pairIndex] = value;
    } else {
      toArr[pairIndex] = value;
    }

    // If we have multiple pairs, store as arrays
    if (fromArr.length > 1 || toArr.length > 1) {
      // Update both fields at once to avoid race conditions
      onUpdate(index, { from: fromArr, to: toArr });
    } else {
      // Single pair - store as strings
      onUpdate(index, field, value);
    }
  };

  // Add a new from/to pair (makes it composite)
  const addPair = () => {
    const fromArr = [...getFromArray()];
    const toArr = [...getToArray()];
    fromArr.push('');
    toArr.push('');
    onUpdate(index, { from: fromArr, to: toArr });
  };

  // Remove a from/to pair
  const removePair = (pairIndex) => {
    const fromArr = [...getFromArray()];
    const toArr = [...getToArray()];
    fromArr.splice(pairIndex, 1);
    toArr.splice(pairIndex, 1);

    // If only one pair left, convert back to strings
    if (fromArr.length <= 1) {
      onUpdate(index, { from: fromArr[0] || '', to: toArr[0] || '' });
    } else {
      onUpdate(index, { from: fromArr, to: toArr });
    }
  };

  // Generate a summary of the relationship
  const getSummary = () => {
    const fromArr = getFromArray().filter(f => f);
    const toArr = getToArray().filter(t => t);

    if (showFrom && fromArr.length > 0 && toArr.length > 0) {
      if (fromArr.length > 1 || toArr.length > 1) {
        return `[${fromArr.join(', ')}] → [${toArr.join(', ')}]`;
      }
      return `${fromArr[0]} → ${toArr[0]}`;
    }
    if (toArr.length === 0) return null;
    if (toArr.length > 1) {
      return `[${toArr.join(', ')}]`;
    }
    return asText(toArr[0]);
  };

  const fromArray = getFromArray();
  const toArray = getToArray();
  const pairCount = Math.max(fromArray.length, toArray.length);

  return (
    <div className={`border rounded-md bg-white transition-shadow ${focusHighlight ? 'border-indigo-400 ring-2 ring-indigo-400 ring-offset-1' : 'border-gray-200'}`}>
      {/* Header - Always visible */}
      <div
        className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-gray-50"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <LinkIcon className="size-3 text-indigo-600 shrink-0" />
            <span className="text-xs font-medium text-gray-900">{t('relationship.title')}</span>
            {item.type && (
              <span className="text-xs px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded">{asText(item.type)}</span>
            )}
            {isComposite && (
              <span className="text-xs px-1.5 py-0.5 bg-indigo-100 text-indigo-600 rounded">{t('relationship.composite')}</span>
            )}
          </div>
          <div className="text-xs text-gray-600 mt-0.5 truncate">
            {getSummary() ? (
              <span className="font-mono">{getSummary()}</span>
            ) : (
              <span className="italic text-gray-400">{t('relationship.new')}</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsExpanded(!isExpanded);
          }}
          className="p-1 hover:bg-gray-100 rounded"
        >
          <ChevronRightIcon
            className={`h-3 w-3 text-gray-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
          />
        </button>
      </div>

      {/* Expandable content */}
      {isExpanded && (
        <div className="border-t border-gray-200 px-3 py-3 space-y-3">
          {/* Type row */}
          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-11">
              <label className="block text-xs font-medium text-gray-700 mb-0.5">{t('relationship.type.label')}</label>
              {/* Free text with suggestions: ODCS defines the type as a string, so values such as
                  `many-to-one` are kept and editable, not only the suggested ones. */}
              <input
                type="text"
                list={typeOptionsListId}
                value={item.type || ''}
                onChange={(e) => onUpdate(index, 'type', e.target.value)}
                placeholder={t('enum.selectOrType')}
                className={inputClasses}
              />
              <datalist id={typeOptionsListId}>
                {relationshipTypeOptions.map(opt => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>
            <button
              type="button"
              onClick={() => onRemove(index)}
              className="p-1 text-gray-400 cursor-pointer border border-gray-300 rounded hover:text-red-400 hover:border-red-400 transition-colors justify-self-end"
              title={t('relationship.remove')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>

          {/* From and To pairs */}
          {showFrom ? (
            <div className="space-y-2">
              {Array.from({ length: pairCount }).map((_, pairIndex) => (
                <div key={pairIndex} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-5">
                    <Combobox
                      label={pairIndex === 0 ? <span className="text-xs font-medium text-gray-700">{t('relationship.from')}</span> : null}
                      options={schemaPropertySuggestions}
                      value={fromArray[pairIndex] || ''}
                      onChange={(val) => updatePair(pairIndex, 'from', val)}
                      placeholder="schema.property"
                      acceptAnyInput={true}
                      filterKey="name"
                      displayValue={(opt) => opt?.name || opt || ''}
                      hasError={!isValidPath(fromArray[pairIndex])}
                    />
                  </div>
                  <div className="col-span-5">
                    <Combobox
                      label={pairIndex === 0 ? <span className="text-xs font-medium text-gray-700">{t('relationship.to')}</span> : null}
                      options={schemaPropertySuggestions}
                      value={toArray[pairIndex] || ''}
                      onChange={(val) => updatePair(pairIndex, 'to', val)}
                      placeholder="schema.property"
                      acceptAnyInput={true}
                      filterKey="name"
                      displayValue={(opt) => opt?.name || opt || ''}
                      hasError={!isValidPath(toArray[pairIndex])}
                    />
                  </div>
                  <div className="col-span-2 flex justify-end gap-1">
                    {pairCount > 1 && (
                      <button
                        type="button"
                        onClick={() => removePair(pairIndex)}
                        className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                        title={t('relationship.removePair')}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {toArray.some((to) => !isValidPath(to)) && (
                <p className="text-xs text-red-600">{t('relationship.targetNotFound')}</p>
              )}
              <button
                type="button"
                onClick={addPair}
                className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
              >
                + {t('relationship.addPair')}
              </button>
            </div>
          ) : (
            <div>
              <Combobox
                label={<span className="text-xs font-medium text-gray-700">{t('relationship.to')}</span>}
                options={schemaPropertySuggestions}
                value={item.to || ''}
                onChange={(val) => onUpdate(index, 'to', val)}
                placeholder="schema.property"
                acceptAnyInput={true}
                filterKey="name"
                displayValue={(opt) => opt?.name || opt || ''}
                hasError={!isValidPath(item.to)}
              />
              {!isValidPath(item.to) && (
                <p className="mt-1 text-xs text-red-600">{t('relationship.targetNotFound')}</p>
              )}
            </div>
          )}

          {/* Custom properties */}
          <CustomPropertiesEditor
            value={item.customProperties}
            onChange={(v) => onUpdate(index, 'customProperties', v)}
            showDescription={true}
          />

          <StableIdAdvancedSection
            name={`relationship-id-${index}`}
            definition="RelationshipBase"
            value={item.id}
            onChange={(id) => onUpdate(index, 'id', id)}
            siblingIds={siblingIds}
          />
        </div>
      )}
    </div>
  );
};

export default RelationshipEditor;
