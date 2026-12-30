import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import CustomPropertyIcon from './icons/CustomPropertyIcon.jsx';
import ChevronRightIcon from './icons/ChevronRightIcon.jsx';
import TypedArrayEditor from './TypedArrayEditor.jsx';
import ObjectYamlEditor from './ObjectYamlEditor.jsx';
import TypeChangeWarning from './TypeChangeWarning.jsx';
import { usePendingTypeChange } from '../../hooks/usePendingTypeChange.js';
import { useSchemaProperty } from '../../hooks/useSchemaCapability.js';
import { StableIdAdvancedSection } from './StableIdField.jsx';
import { asObject } from '../../utils/lenientValues.js';

// A value is "empty" when there is nothing to lose by changing its type.
const isEmptyValue = (val) =>
  val === null ||
  val === undefined ||
  val === '' ||
  (Array.isArray(val) && val.length === 0) ||
  (typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length === 0);

// Changing a custom-property value type is destructive when the current value holds
// content that the new type cannot carry over. Any target other than "string" (which
// simply stringifies the current value) resets the field to an empty default.
const isDestructiveTypeChange = (val, newType) => !isEmptyValue(val) && newType !== 'string';

/**
 * CustomPropertiesEditor component for editing custom properties
 * Provides a consistent interface across the application with expandable cards
 *
 * @param {Array} value - Array of custom property objects
 * @param {Function} onChange - Callback when array changes
 * @param {boolean} showDescription - Whether to show description field (default: false)
 */
const CustomPropertiesEditor = ({ value, onChange, showDescription = false, managedProperties = [] }) => {
  const { t } = useTranslation();
  // Normalize value to array format
  // Handle both array format [{property, value}] and object format {key: value}
  const normalizedValue = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.entries(value).map(([key, val]) => ({ property: key, value: val }))
      : [];

  // Filter out properties that are managed by customization fields
  const managedSet = managedProperties.length > 0 ? new Set(managedProperties) : null;
  const displayedValue = managedSet
    ? normalizedValue.filter((item) => !managedSet.has(item?.property))
    : normalizedValue;

  // Map displayed index back to normalizedValue index
  const displayedIndices = managedSet
    ? normalizedValue.reduce((acc, item, i) => {
        if (!managedSet.has(item?.property)) acc.push(i);
        return acc;
      }, [])
    : normalizedValue.map((_, i) => i);

  const handleAdd = () => {
    const newItem = { property: '', value: '' };
    if (showDescription) newItem.description = '';
    const updatedArray = [...normalizedValue, newItem];
    onChange(updatedArray);
  };

  const handleRemove = (displayIndex) => {
    const realIndex = displayedIndices[displayIndex];
    const updatedArray = normalizedValue.filter((_, i) => i !== realIndex);
    onChange(updatedArray.length > 0 ? updatedArray : undefined);
  };

  const handleUpdate = (displayIndex, fieldName, fieldValue) => {
    const realIndex = displayedIndices[displayIndex];
    const updatedArray = [...normalizedValue];
    updatedArray[realIndex] = { ...asObject(updatedArray[realIndex]), [fieldName]: fieldValue };
    onChange(updatedArray);
  };

  return (
    <div className="space-y-2">
      {/* Header with label and add button */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-gray-700">{t('customProperty.heading')}</label>
        <button
          type="button"
          onClick={handleAdd}
          className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
        >
          + {t('customProperty.add')}
        </button>
      </div>

      {/* Existing properties */}
      {displayedValue.map((item, index) => (
        <CustomPropertyCard
          key={displayedIndices[index]}
          item={asObject(item)}
          index={index}
          showDescription={showDescription}
          siblingIds={normalizedValue.filter((_, i) => i !== displayedIndices[index]).map((p) => p?.id).filter(Boolean)}
          onUpdate={handleUpdate}
          onRemove={handleRemove}
        />
      ))}
    </div>
  );
};

const CustomPropertyCard = ({ item, index, showDescription, siblingIds, onUpdate, onRemove }) => {
  const { t } = useTranslation();
  // ODCS 3.2.0+: vendor attribution on custom properties
  const showVendor = useSchemaProperty('vendor', 'CustomProperty');
  const [isExpanded, setIsExpanded] = useState(!item.property);

  const inputClasses = "w-full rounded border border-gray-300 bg-white px-2 py-1 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-xs";
  const selectClasses = "rounded border border-gray-300 bg-white px-1 py-0.5 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 text-xs text-gray-600";

  // Detect value type from actual value
  const detectType = (val) => {
    if (val === null || val === undefined) return 'string';
    if (typeof val === 'boolean') return 'boolean';
    if (typeof val === 'number') return 'number';
    if (Array.isArray(val)) return 'array';
    if (typeof val === 'object') return 'object';
    return 'string';
  };

  // Convert a text input into the typed scalar value. Array and object values are edited
  // by dedicated components (TypedArrayEditor / ObjectYamlEditor), so only the scalar
  // types flow through here.
  const convertValue = (strVal, type) => {
    if (type === 'number') {
      const num = parseFloat(strVal);
      return isNaN(num) ? 0 : num;
    }
    if (type === 'boolean') {
      return strVal === 'true';
    }
    return strVal;
  };

  // Get string representation for display
  const getValueString = (val, type) => {
    if (type === 'array' || type === 'object') {
      // If it's already a string, return it as-is
      if (typeof val === 'string') {
        return val;
      }
      // If it's an actual object/array, stringify it
      try {
        return JSON.stringify(val, null, 2);
      } catch {
        return JSON.stringify(val);
      }
    }
    if (type === 'boolean') {
      return val === true ? 'true' : val === false ? 'false' : '';
    }
    return val?.toString() || '';
  };

  const applyTypeChange = (newType) => {
    const currentType = detectType(item.value);
    if (currentType === newType) return;

    let newValue;
    if (newType === 'string') {
      newValue = getValueString(item.value, currentType);
    } else if (newType === 'number') {
      newValue = 0;
    } else if (newType === 'boolean') {
      newValue = false;
    } else if (newType === 'array') {
      newValue = [];
    } else if (newType === 'object') {
      newValue = {};
    }

    onUpdate(index, 'value', newValue);
  };

  // Confirm destructive type changes before they clear the current value.
  const { pendingType, request: requestTypeChange, confirm: confirmTypeChange, cancel: cancelTypeChange } =
    usePendingTypeChange(applyTypeChange);

  const handleValueChange = (strVal, type) => {
    const converted = convertValue(strVal, type);
    onUpdate(index, 'value', converted);
  };

  const type = detectType(item.value);

  // Get summary line showing key = value
  const getSummaryLine = () => {
    if (!item.property && !item.value) return null;

    const key = item.property || '';
    let valStr = getValueString(item.value, type);

    // For arrays/objects, show compact version
    if (type === 'array' || type === 'object') {
      valStr = JSON.stringify(item.value);
    }

    // Truncate the combined string if too long
    const combined = `${key} = ${valStr}`;
    return combined.length > 60 ? combined.substring(0, 60) + '...' : combined;
  };

  return (
    <div className="border border-gray-200 rounded-md bg-white">
      {/* Header - Always visible */}
      <div
        className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-gray-50"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <CustomPropertyIcon className="size-3 text-indigo-600 shrink-0" />
            <span className="text-xs font-medium text-gray-900">{t('customProperty.title')}</span>
            <span className="text-xs px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded">{type}</span>
          </div>
          <div className="text-xs text-gray-600 mt-0.5 truncate">
            {getSummaryLine() ? (
              <span className="font-mono">{getSummaryLine()}</span>
            ) : (
              <span className="italic text-gray-400">{t('customProperty.new')}</span>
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
          {/* Property field with remove button */}
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-gray-700 mb-1">{t('customProperty.property.label')}</label>
              <input
                type="text"
                value={item.property || ''}
                onChange={(e) => onUpdate(index, 'property', e.target.value)}
                className={inputClasses}
                placeholder="myCustomProperty"
              />
            </div>
            <button
              type="button"
              onClick={() => onRemove(index)}
              className="p-1 text-gray-400 cursor-pointer border border-gray-300 rounded hover:text-red-400 hover:border-red-400 transition-colors shrink-0"
              title={t('customProperty.remove')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>

          {/* Vendor (ODCS 3.2.0+) */}
          {(showVendor || item.vendor) && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">{t('customProperty.vendor.label')}</label>
              <input
                type="text"
                value={item.vendor || ''}
                onChange={(e) => onUpdate(index, 'vendor', e.target.value || undefined)}
                className={inputClasses}
                placeholder={t('customProperty.vendor.placeholder')}
              />
            </div>
          )}

          {/* Value field (below the property) */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 h-6">
              <label className="text-xs font-medium text-gray-700">{t('customProperty.value.label')}</label>
              <select
                value={type}
                onChange={(e) => requestTypeChange(e.target.value, isDestructiveTypeChange(item.value, e.target.value))}
                className={selectClasses}
              >
                <option value="string">string</option>
                <option value="number">number</option>
                <option value="boolean">boolean</option>
                <option value="array">array</option>
                <option value="object">object</option>
              </select>
            </div>
            {pendingType && (
              <TypeChangeWarning
                targetType={pendingType}
                onConfirm={confirmTypeChange}
                onCancel={cancelTypeChange}
              />
            )}
            {type === 'boolean' ? (
              <select
                value={item.value === true ? 'true' : item.value === false ? 'false' : ''}
                onChange={(e) => handleValueChange(e.target.value, 'boolean')}
                className={inputClasses}
              >
                <option value="false">false</option>
                <option value="true">true</option>
              </select>
            ) : type === 'number' ? (
              <input
                type="number"
                step="any"
                value={item.value ?? ''}
                onChange={(e) => handleValueChange(e.target.value, 'number')}
                className={inputClasses}
                placeholder="0"
              />
            ) : type === 'array' ? (
              <TypedArrayEditor
                value={Array.isArray(item.value) ? item.value : []}
                onChange={(val) => onUpdate(index, 'value', val)}
              />
            ) : type === 'object' ? (
              <ObjectYamlEditor
                kind="object"
                value={item.value && typeof item.value === 'object' && !Array.isArray(item.value) ? item.value : {}}
                onChange={(val) => onUpdate(index, 'value', val)}
              />
            ) : (
              <input
                type="text"
                value={getValueString(item.value, type)}
                onChange={(e) => handleValueChange(e.target.value, type)}
                className={inputClasses}
                placeholder={t('customProperty.value.placeholder')}
              />
            )}
          </div>

          {/* Description field (optional) */}
          {showDescription && (
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-0.5">{t('customProperty.description.label')}</label>
              <textarea
                value={item.description || ''}
                onChange={(e) => onUpdate(index, 'description', e.target.value)}
                className={inputClasses}
                placeholder={t('customProperty.description.placeholder')}
                rows={1}
              />
            </div>
          )}

          <StableIdAdvancedSection
            name={`custom-property-id-${index}`}
            definition="CustomProperty"
            value={item.id}
            onChange={(id) => onUpdate(index, 'id', id)}
            siblingIds={siblingIds}
          />
        </div>
      )}
    </div>
  );
};

export default CustomPropertiesEditor;
