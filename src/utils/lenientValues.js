/*
 * A document can hold a value of another type than the schema says, for example text instead of a
 * list. The forms still have to show it, so that it can be corrected. These only change what a form
 * works with, not the document.
 */

/** The value as a list: a single value becomes its only entry. Entries stay as they are. */
export const asList = (value) => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);

/** The entry of a list as an object, empty if it is something else. */
export const asObject = (value) => (value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {});

/** The value as text. Lists and objects as JSON, since React can't render an object. */
export const asText = (value) => {
  if (value === undefined || value === null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
};
