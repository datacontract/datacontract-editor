import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '../ui/index.js';
import { isSafeKey } from '../../utils/safeProperty.js';
import ValidatedInput from '../ui/ValidatedInput.jsx';
import CustomPropertiesEditor from '../ui/CustomPropertiesEditor.jsx';
import { StableIdAdvancedSection } from '../ui/StableIdField.jsx';
import QuestionMarkCircleIcon from '../ui/icons/QuestionMarkCircleIcon.jsx';
import { useEditorStore } from '../../store.js';
import { useCustomization, useIsPropertyHidden, useStandardPropertyOverride } from '../../hooks/useCustomization.js';
import { CustomSections, UngroupedCustomProperties } from '../ui/CustomSection.jsx';
import { asList, asObject, asText } from '../../utils/lenientValues.js';

const RolesList = ({ roles: givenRoles, onUpdate, className = '', serverName = null }) => {
  const { t } = useTranslation();
  const roles = asList(givenRoles);
  const [lastAddedIndex, setLastAddedIndex] = useState(null);
  const roleInputRefs = useRef({});

  // Update a specific role
  const updateRole = (index, field, value) => {
    const updatedRoles = [...roles];
    updatedRoles[index] = {
      ...asObject(updatedRoles[index]),
      [field]: value || undefined
    };
    onUpdate(updatedRoles);
  };

  // Add a new role
  const addRole = () => {
    // Determine the prefix based on context
    const prefix = serverName ? `${serverName}.` : '';
    const pattern = serverName
      ? new RegExp(`^${serverName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.myrole(\\d+)$`)
      : /^myrole(\d+)$/;

    // Find the highest number in existing "myroleN" or "servername.myroleN" patterns
    let maxNumber = 0;
    roles.forEach(roleItem => {
      const match = asText(roleItem?.role).match(pattern);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNumber) {
          maxNumber = num;
        }
      }
    });

    const newRole = {
      role: `${prefix}myrole${maxNumber + 1}`,
      description: ''
    };
    const newIndex = roles.length;
    setLastAddedIndex(newIndex);
    onUpdate([...roles, newRole]);
  };

  // Auto-focus and select the newly added role input
  useEffect(() => {
    if (lastAddedIndex !== null && roleInputRefs.current[lastAddedIndex]) {
      const input = roleInputRefs.current[lastAddedIndex];
      input.focus();
      input.select();
      setLastAddedIndex(null);
    }
  }, [lastAddedIndex, roles]);

  // Remove a role
  const removeRole = (index) => {
    const updatedRoles = roles.filter((_, i) => i !== index);
    onUpdate(updatedRoles);
  };

  return (
    <div className={className}>
      <label className="block text-xs font-medium text-gray-700 mb-1">
        {t('rolesList.accessRoles')}
      </label>

      {roles.length > 0 && (
        <div className="space-y-3 mb-2">
          {roles.map((roleItem, index) => (
              <RoleItem
                key={index}
                roleItem={asObject(roleItem)}
                index={index}
                updateRole={updateRole}
                removeRole={removeRole}
                roleInputRefs={roleInputRefs}
                siblingIds={roles.filter((_, i) => i !== index).map((r) => r?.id).filter(Boolean)}
              />
            )
          )}
        </div>
      )}

      <button
        type="button"
        onClick={addRole}
        className="w-full px-2 py-1 border-2 border-dashed border-gray-300 rounded text-xs text-gray-600 hover:border-indigo-400 hover:text-indigo-600"
      >
        {t('rolesList.addRole')}
      </button>
    </div>
  );
};

const RoleItem = ({ roleItem, index, updateRole, removeRole, roleInputRefs, siblingIds }) => {
  const { t } = useTranslation();
  const yamlParts = useEditorStore((state) => state.yamlParts);

  // Get customization config for roles level
  const { customProperties: customPropertyConfigs, customSections } = useCustomization('roles');

  // Check hidden status for standard properties
  const isRoleHidden = useIsPropertyHidden('roles', 'role');
  const isDescriptionHidden = useIsPropertyHidden('roles', 'description');
  const isAccessHidden = useIsPropertyHidden('roles', 'access');
  const isFirstLevelApproversHidden = useIsPropertyHidden('roles', 'firstLevelApprovers');
  const isSecondLevelApproversHidden = useIsPropertyHidden('roles', 'secondLevelApprovers');

  // Get standard property overrides
  const roleOverride = useStandardPropertyOverride('roles', 'role');
  const accessOverride = useStandardPropertyOverride('roles', 'access');
  const firstLevelApproversOverride = useStandardPropertyOverride('roles', 'firstLevelApprovers');
  const secondLevelApproversOverride = useStandardPropertyOverride('roles', 'secondLevelApprovers');

  // Convert array format to object lookup for UI components
  const customPropertiesLookup = useMemo(() => {
    const cp = roleItem.customProperties;
    if (!Array.isArray(cp)) return cp || {};
    return cp.reduce((acc, item) => {
      if (item?.property !== undefined && isSafeKey(item.property)) {
        acc[item.property] = item.value;
      }
      return acc;
    }, {});
  }, [roleItem.customProperties]);

  // Build context for condition evaluation
  const roleContext = useMemo(() => ({
    role: roleItem.role,
    description: roleItem.description,
    access: roleItem.access,
    firstLevelApprovers: roleItem.firstLevelApprovers,
    secondLevelApprovers: roleItem.secondLevelApprovers,
    ...customPropertiesLookup,
  }), [roleItem, customPropertiesLookup]);

  // Handle custom property changes - stores as array format per ODCS standard
  const updateCustomProperty = useCallback((propName, value) => {
    // Convert object format to array format if needed
    let currentArray;
    const cp = roleItem.customProperties;
    if (Array.isArray(cp)) {
      currentArray = cp;
    } else if (cp && typeof cp === 'object') {
      currentArray = Object.entries(cp).map(([k, v]) => ({ property: k, value: v }));
    } else {
      currentArray = [];
    }

    if (value === undefined) {
      const updated = currentArray.filter(item => item.property !== propName);
      updateRole(index, 'customProperties', updated.length > 0 ? updated : undefined);
    } else {
      const existingIndex = currentArray.findIndex(item => item.property === propName);
      if (existingIndex >= 0) {
        const updated = [...currentArray];
        updated[existingIndex] = { property: propName, value };
        updateRole(index, 'customProperties', updated);
      } else {
        updateRole(index, 'customProperties', [...currentArray, { property: propName, value }]);
      }
    }
  }, [roleItem.customProperties, index, updateRole]);

  return (
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2 grid grid-cols-12 gap-2 items-end">
                    {!isRoleHidden && (
                      <div className="col-span-11">
                        <ValidatedInput
                          ref={(el) => roleInputRefs.current[index] = el}
                          name={`role-${index}`}
                          label={roleOverride?.title || t('rolesList.role.label')}
                          value={roleItem.role || ''}
                          onChange={(e) => updateRole(index, 'role', e.target.value)}
                          required={roleOverride?.required ?? true}
                          tooltip={roleOverride?.description || t('rolesList.role.tooltip')}
                          placeholder={roleOverride?.placeholder || "arn:aws:iam::123456789:role/DataReader"}
                          pattern={roleOverride?.pattern}
                          patternMessage={roleOverride?.patternMessage}
                          minLength={roleOverride?.minLength}
                          maxLength={roleOverride?.maxLength}
                          className="bg-white"
                          externalErrors={[]}
                          validationKey={`roles.${index}.role`}
                          validationSection="Roles"
                        />
                      </div>
                    )}
                    {isRoleHidden && <div className="col-span-11"></div>}
                    <button
                      type="button"
                      onClick={() => removeRole(index)}
                      className="p-1 text-gray-400 cursor-pointer border border-gray-300 rounded hover:text-red-400 hover:border-red-400 transition-colors justify-self-end"
                      title={t('rolesList.remove')}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>
                {!isAccessHidden && (
                  <ValidatedInput
                    name={`role-${index}-access`}
                    label={accessOverride?.title || t('rolesList.access.label')}
                    value={roleItem.access || ''}
                    onChange={(e) => updateRole(index, 'access', e.target.value)}
                    required={accessOverride?.required}
                    tooltip={accessOverride?.description || t('rolesList.access.tooltip')}
                    placeholder={accessOverride?.placeholder || "read"}
                    pattern={accessOverride?.pattern}
                    patternMessage={accessOverride?.patternMessage}
                    minLength={accessOverride?.minLength}
                    maxLength={accessOverride?.maxLength}
                    className="bg-white"
                  />
                )}
                {!isDescriptionHidden && (
                  <div className="sm:col-span-2">
                    <div className="flex items-center gap-1 mb-1">
                      <label className="block text-xs font-medium leading-4 text-gray-900">
                        {t('rolesList.description.label')}
                      </label>
                      <Tooltip content={t('rolesList.description.tooltip')}>
                        <QuestionMarkCircleIcon />
                      </Tooltip>
                    </div>
                    <textarea
                      rows={2}
                      value={roleItem.description || ''}
                      onChange={(e) => updateRole(index, 'description', e.target.value)}
                      className="block w-full rounded-md border-0 py-1.5 pl-2 pr-3 text-gray-900 bg-white shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 text-xs leading-4"
                      placeholder={t('rolesList.description.placeholder')}
                    />
                  </div>
                )}
                {!isFirstLevelApproversHidden && (
                  <ValidatedInput
                    name={`role-${index}-firstLevelApprovers`}
                    label={firstLevelApproversOverride?.title || t('rolesList.firstLevelApprovers.label')}
                    value={roleItem.firstLevelApprovers || ''}
                    onChange={(e) => updateRole(index, 'firstLevelApprovers', e.target.value)}
                    required={firstLevelApproversOverride?.required}
                    tooltip={firstLevelApproversOverride?.description || t('rolesList.firstLevelApprovers.tooltip')}
                    placeholder={firstLevelApproversOverride?.placeholder || "manager@example.com"}
                    pattern={firstLevelApproversOverride?.pattern}
                    patternMessage={firstLevelApproversOverride?.patternMessage}
                    minLength={firstLevelApproversOverride?.minLength}
                    maxLength={firstLevelApproversOverride?.maxLength}
                    className="bg-white"
                    data-1p-ignore
                  />
                )}
                {!isSecondLevelApproversHidden && (
                  <ValidatedInput
                    name={`role-${index}-secondLevelApprovers`}
                    label={secondLevelApproversOverride?.title || t('rolesList.secondLevelApprovers.label')}
                    value={roleItem.secondLevelApprovers || ''}
                    onChange={(e) => updateRole(index, 'secondLevelApprovers', e.target.value)}
                    required={secondLevelApproversOverride?.required}
                    tooltip={secondLevelApproversOverride?.description || t('rolesList.secondLevelApprovers.tooltip')}
                    placeholder={secondLevelApproversOverride?.placeholder || "director@example.com"}
                    pattern={secondLevelApproversOverride?.pattern}
                    patternMessage={secondLevelApproversOverride?.patternMessage}
                    minLength={secondLevelApproversOverride?.minLength}
                    maxLength={secondLevelApproversOverride?.maxLength}
                    className="bg-white"
                    data-1p-ignore
                  />
                )}

                {/* Custom Sections from Customization */}
                <div className="sm:col-span-2">
                  <CustomSections
                    customSections={customSections}
                    customProperties={customPropertyConfigs}
                    values={customPropertiesLookup}
                    onPropertyChange={updateCustomProperty}
                    context={roleContext}
                    yamlParts={yamlParts}
                    validationKeyPrefix={`roles.${index}`}
                    validationSection="Roles"
                  />
                </div>

                {/* Ungrouped Custom Properties */}
                <div className="sm:col-span-2">
                  <UngroupedCustomProperties
                    customProperties={customPropertyConfigs}
                    customSections={customSections}
                    values={customPropertiesLookup}
                    onPropertyChange={updateCustomProperty}
                    context={roleContext}
                    yamlParts={yamlParts}
                    validationKeyPrefix={`roles.${index}`}
                    validationSection="Roles"
                  />
                </div>

                <div className="sm:col-span-2">
                  <CustomPropertiesEditor
                    value={roleItem.customProperties || []}
                    onChange={(customProperties) => updateRole(index, 'customProperties', customProperties)}
                    showDescription={true}
                    managedProperties={customPropertyConfigs.map(c => c.property)}
                  />
                </div>

                {/* Advanced: stable id */}
                <StableIdAdvancedSection
                  className="sm:col-span-2"
                  name={`role-id-${index}`}
                  definition="Role"
                  customizationLevel="roles"
                  value={roleItem.id}
                  onChange={(id) => updateRole(index, 'id', id)}
                  siblingIds={siblingIds}
                />
              </div>
            </div>
  );
};

export default RolesList;
