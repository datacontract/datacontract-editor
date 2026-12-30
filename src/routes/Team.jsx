import { useMemo, useCallback, useEffect, useState } from 'react';
import { useEditorStore } from '../store.js';
import { isSafeKey } from '../utils/safeProperty.js';
import TagsInput from '../components/ui/TagsInput.jsx';
import AuthoritativeDefinitionsEditor from '../components/ui/AuthoritativeDefinitionsEditor.jsx';
import CustomPropertiesEditor from '../components/ui/CustomPropertiesEditor.jsx';
import TeamMember from '../components/features/TeamMember.jsx';
import TeamSelector from '../components/features/TeamSelector.jsx';
import { hasTeamOverrides } from '../utils/teamTree.js';
import { StableIdAdvancedSection } from '../components/ui/StableIdField.jsx';
import {useShallow} from "zustand/react/shallow";
import { useCustomization, useIsPropertyHidden, useStandardPropertyOverride, convertEnumToOptions } from '../hooks/useCustomization.js';
import { CustomSections, UngroupedCustomProperties } from '../components/ui/CustomSection.jsx';
import ValidatedInput from '../components/ui/ValidatedInput.jsx';
import ValidatedTextarea from '../components/ui/ValidatedTextarea.jsx';
import { ValidatedCombobox } from '../components/ui/index.js';
import { useTranslation } from 'react-i18next';
import { asList, asObject } from '../utils/lenientValues.js';

const Team = () => {
  const { t } = useTranslation();
	const team = useEditorStore(useShallow((state) => state.getValue('team')))
	const setValue = useEditorStore(useShallow((state) => state.setValue))
  const editorConfig = useEditorStore((state) => state.editorConfig);
  const yamlParts = useEditorStore((state) => state.yamlParts);

	const members = asList(asObject(team).members);

  // Get customization config for team level
  const { customProperties: customPropertyConfigs, customSections } = useCustomization('team');

  // Check hidden status for standard properties
  const isNameHidden = useIsPropertyHidden('team', 'name');
  const isDescriptionHidden = useIsPropertyHidden('team', 'description');
  const isTagsHidden = useIsPropertyHidden('team', 'tags');

  // Get standard property overrides
  const nameOverride = useStandardPropertyOverride('team', 'name');
  const descriptionOverride = useStandardPropertyOverride('team', 'description');
  const nameOptions = convertEnumToOptions(nameOverride?.enum);

  // With a team list from the host, the team is picked from it and its details (description,
  // members, ...) come from the host. The other fields only show on request or when the contract
  // already sets them, so values in the contract are never hidden.
  const teamDirectory = editorConfig?.teams?.length > 0 ? editorConfig.teams : null;
  const usesTeamSelector = !!teamDirectory && !isNameHidden;
  const hasOverrides = hasTeamOverrides(team, customPropertyConfigs.map(c => c.property));
  const [overridesRequested, setOverridesRequested] = useState(false);
  const showOverrideFields = !usesTeamSelector || hasOverrides || overridesRequested;

  // Convert array format to object lookup for UI components
  const customPropertiesLookup = useMemo(() => {
    const cp = team?.customProperties;
    if (!Array.isArray(cp)) return cp || {};
    return cp.reduce((acc, item) => {
      if (item?.property !== undefined && isSafeKey(item.property)) {
        acc[item.property] = item.value;
      }
      return acc;
    }, {});
  }, [team?.customProperties]);

  // Build context for condition evaluation
  const teamContext = useMemo(() => ({
    name: team?.name,
    description: team?.description,
    ...customPropertiesLookup,
  }), [team, customPropertiesLookup]);

	// Handle old flat team structure
	useEffect(() => {
		if(team && Array.isArray(team)) {
			setValue('team', {
				members: team,
			})
		}
	}, [])

  // Update team object in YAML
  const updateTeamObject = (updates) => {
    try {

      // Build team object
      const teamObj = {
        ...(team || {}),
        ...updates
      };

      // Clean up undefined/empty values
      Object.keys(teamObj).forEach(key => {
        if (teamObj[key] === undefined || teamObj[key] === '' ||
            (Array.isArray(teamObj[key]) && teamObj[key].length === 0)) {
          delete teamObj[key];
        }
      });

      // Update in store/yaml
      if (Object.keys(teamObj).length > 0) {
        setValue('team', teamObj);
      }

    } catch (error) {
      console.error('Error updating YAML:', error);
    }
  };

  // Update a team-level field
  const updateTeamField = (field, value) => {
    updateTeamObject({ [field]: value || undefined });
  };

  // Handle custom property changes - stores as array format per ODCS standard
  const updateCustomProperty = useCallback((propName, value) => {
    // Convert object format to array format if needed
    let currentArray;
    const cp = team?.customProperties;
    if (Array.isArray(cp)) {
      currentArray = cp;
    } else if (cp && typeof cp === 'object') {
      currentArray = Object.entries(cp).map(([k, v]) => ({ property: k, value: v }));
    } else {
      currentArray = [];
    }

    if (value === undefined) {
      const updated = currentArray.filter(item => item.property !== propName);
      updateTeamField('customProperties', updated.length > 0 ? updated : undefined);
    } else {
      const existingIndex = currentArray.findIndex(item => item.property === propName);
      if (existingIndex >= 0) {
        const updated = [...currentArray];
        updated[existingIndex] = { property: propName, value };
        updateTeamField('customProperties', updated);
      } else {
        updateTeamField('customProperties', [...currentArray, { property: propName, value }]);
      }
    }
  }, [team?.customProperties, updateTeamField]);

  // Update members array
  const updateMembersArray = (members) => {
    updateTeamObject({ members: members && members.length > 0 ? members : undefined });
  };

  // Update a specific member
  const updateMember = (index, field, value) => {
    const updatedMembers = [...members];
    updatedMembers[index] = {
      ...asObject(updatedMembers[index]),
      [field]: value || undefined
    };
    updateMembersArray(updatedMembers);
  };

  // Add a new member
  const addMember = () => {
    const newMember = {
      username: '',
      name: '',
      role: ''
    };
    updateMembersArray([...members, newMember]);
  };

  // Remove a member
  const removeMember = (index) => {
    const updatedMembers = members.filter((_, i) => i !== index);
    updateMembersArray(updatedMembers);
  };

  return (
    <div className="h-full flex flex-col bg-white">
      <div className="flex-1 overflow-y-auto p-4">
        <div className="space-y-4">
          <div>
            <h3 className="text-base font-semibold leading-6 text-gray-900">{t('team.heading')}</h3>
            <p className="mt-1 text-xs leading-4 text-gray-500 mb-4">
              {t('team.section.description')}
            </p>

            <div className="space-y-4">
              {/* Team Name */}
              {usesTeamSelector && (
                <div className="space-y-2">
                  <TeamSelector
                    name="teamName"
                    label={nameOverride?.title || t('team.selector.label')}
                    tooltip={nameOverride?.description}
                    required={nameOverride?.required}
                    teams={teamDirectory}
                    value={team?.name || ''}
                    onChange={(selectedValue) => updateTeamField('name', selectedValue)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs leading-4 text-gray-500">
                      {hasOverrides ? t('team.selector.overridesPresent') : t('team.selector.managedHint')}
                    </p>
                    {!hasOverrides && (
                      <button
                        type="button"
                        aria-pressed={overridesRequested}
                        onClick={() => setOverridesRequested(!overridesRequested)}
                        className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium leading-4 ring-1 ring-inset ${
                          overridesRequested
                            ? 'bg-indigo-50 text-indigo-700 ring-indigo-600'
                            : 'bg-white text-gray-700 ring-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {t('team.selector.overrideFields')}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!usesTeamSelector && !isNameHidden && (
                (() => {
                  return nameOptions ? (
                    <ValidatedCombobox
                      name="teamName"
                      label={nameOverride?.title || t('team.name.label')}
                      options={nameOptions}
                      value={team?.name || ''}
                      onChange={(selectedValue) => updateTeamField('name', selectedValue || undefined)}
                      placeholder={nameOverride?.placeholder || t('team.name.placeholder')}
                      tooltip={nameOverride?.description}
                      required={nameOverride?.required}
                      pattern={nameOverride?.pattern}
                      patternMessage={nameOverride?.patternMessage}
                      acceptAnyInput={false}
                      allowCustomValue={false}
                    />
                  ) : (
                    <ValidatedInput
                      name="teamName"
                      label={nameOverride?.title || t('team.name.label')}
                      value={team?.name || ''}
                      onChange={(e) => updateTeamField('name', e.target.value)}
                      placeholder={nameOverride?.placeholder || "Data Engineering Team"}
                      required={nameOverride?.required}
                      tooltip={nameOverride?.description}
                      pattern={nameOverride?.pattern}
                      patternMessage={nameOverride?.patternMessage}
                      minLength={nameOverride?.minLength}
                      maxLength={nameOverride?.maxLength}
                    />
                  );
                })()
              )}

              {/* Team Description */}
              {showOverrideFields && !isDescriptionHidden && (
                <ValidatedTextarea
                  name="team-description"
                  label={descriptionOverride?.title || t('team.description.label')}
                  value={team?.description || ''}
                  onChange={(e) => updateTeamField('description', e.target.value)}
                  placeholder={descriptionOverride?.placeholder || t('team.description.placeholder')}
                  required={descriptionOverride?.required}
                  tooltip={descriptionOverride?.description}
                  minLength={descriptionOverride?.minLength}
                  maxLength={descriptionOverride?.maxLength}
                  rows={3}
                />
              )}

              {/* Team Tags */}
              {showOverrideFields && !isTagsHidden && (
                <TagsInput
                  label={t('team.tags.label')}
                  value={team?.tags}
                  onChange={(value) => updateTeamField('tags', value)}
                  placeholder={t('team.tags.placeholder')}
                />
              )}

              {/* Custom Sections from Customization */}
              <CustomSections
                customSections={customSections}
                customProperties={customPropertyConfigs}
                values={customPropertiesLookup}
                onPropertyChange={updateCustomProperty}
                context={teamContext}
                yamlParts={yamlParts}
                validationKeyPrefix="team"
                validationSection="Team"
              />

              {/* Ungrouped Custom Properties */}
              <UngroupedCustomProperties
                customProperties={customPropertyConfigs}
                customSections={customSections}
                values={customPropertiesLookup}
                onPropertyChange={updateCustomProperty}
                context={teamContext}
                yamlParts={yamlParts}
                validationKeyPrefix="team"
                validationSection="Team"
              />

              {showOverrideFields && (
                <>
                {/* Team Custom Properties (raw key-value editor) */}
                <CustomPropertiesEditor
                  value={team?.customProperties}
                  onChange={(value) => updateTeamField('customProperties', value)}
                  managedProperties={customPropertyConfigs.map(c => c.property)}
                />

                {/* Team Authoritative Definitions */}
                <AuthoritativeDefinitionsEditor
                  value={team?.authoritativeDefinitions}
                  onChange={(value) => updateTeamField('authoritativeDefinitions', value)}
                />

                {/* Advanced: stable id, only the team object (not the legacy member array) has one */}
                {!Array.isArray(team) && (
                  <StableIdAdvancedSection
                    name="team-id"
                    definition="Team"
                    customizationLevel="team"
                    value={team?.id}
                    onChange={(id) => updateTeamField('id', id)}
                  />
                )}

                {/* Team Members */}
                <div>
                  {/* Display existing members */}
                  {members.length > 0 && (
                    <div className="space-y-3 mb-2">
                      {members.map((member, index) => (
                        <TeamMember
                          key={index}
                          member={asObject(member)}
                          index={index}
                          onUpdate={updateMember}
                          onRemove={removeMember}
                          siblingIds={members.filter((_, i) => i !== index).map((m) => m?.id).filter(Boolean)}
                        />
                      ))}
                    </div>
                  )}

                  {/* Always show add button */}
                  <button
                    type="button"
                    onClick={addMember}
                    className="w-full px-2 py-1 border-2 border-dashed border-gray-300 rounded text-xs text-gray-600 hover:border-indigo-400 hover:text-indigo-600"
                  >
                    {t('team.addMember')}
                  </button>
                </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Team;
