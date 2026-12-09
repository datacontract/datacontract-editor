/**
 * Custom properties are stored as the ODCS array form: entries of `{ property, value }`.
 * An entry may also carry the other CustomProperty fields (id, description, vendor), which the
 * forms do not edit, so an update to `value` has to leave them in place.
 */

/** [customProperties] as array entries, converting the legacy object form. */
const toArray = (customProperties) => {
	if (Array.isArray(customProperties)) return customProperties;
	if (customProperties && typeof customProperties === 'object') {
		return Object.entries(customProperties).map(([property, value]) => ({ property, value }));
	}
	return [];
};

/**
 * Returns the custom properties with [property] set to [value], or with the entry removed when
 * [value] is undefined. The array is undefined again once the last entry is gone.
 */
export const applyCustomPropertyUpdate = (customProperties, property, value) => {
	const currentArray = toArray(customProperties);

	if (value === undefined) {
		const updated = currentArray.filter((item) => item?.property !== property);
		return updated.length > 0 ? updated : undefined;
	}

	const existingIndex = currentArray.findIndex((item) => item?.property === property);
	if (existingIndex < 0) return [...currentArray, { property, value }];

	const updated = [...currentArray];
	// Keep the fields the form does not own (id, description, vendor, and any unknown one).
	updated[existingIndex] = { ...currentArray[existingIndex], property, value };
	return updated;
};
