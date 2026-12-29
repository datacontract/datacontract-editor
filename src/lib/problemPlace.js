import { isMap, isSeq, LineCounter, parseDocument } from 'yaml';

// What names an entry of a list, the most telling first.
const NAME_KEYS = ['name', 'server', 'property', 'username', 'channel', 'role', 'id'];

function entryName(node) {
  if (!isMap(node)) return null;
  for (const key of NAME_KEYS) {
    const value = node.get(key);
    if (value !== null && ['string', 'number'].includes(typeof value) && String(value).trim()) return String(value);
  }
  return null;
}

/**
 * Where in the document each marker is, for people to read, such as `orders / total / logicalType`.
 * Empty for the document as a whole. Entries of a list are named, or numbered from 1. Plain values
 * in a list, such as tags, stand for themselves in the message.
 */
export function placesOf(yaml, markers) {
  const lineCounter = new LineCounter();
  const doc = parseDocument(yaml, { lineCounter, logLevel: 'silent' });
  return markers.map((marker) => {
    const lineStart = lineCounter.lineStarts[marker.startLineNumber - 1];
    return lineStart === undefined ? '' : placeAt(doc.contents, lineStart + marker.startColumn - 1, marker);
  });
}

function placeAt(root, offset, marker) {
  // A missing property is marked with one character at the start of the object that lacks it.
  const marksStart = marker.endLineNumber === marker.startLineNumber && marker.endColumn - marker.startColumn <= 1;
  const steps = [];
  let node = root;
  while (node) {
    if (isMap(node)) {
      if (marksStart && offset === node.range[0]) break;
      const pair = node.items.find((item) => offset < (item.value?.range?.[1] ?? item.key?.range?.[1] ?? 0));
      if (!pair || offset < pair.key.range[0]) break;
      steps.push(String(pair.key.value ?? pair.key));
      if (offset < pair.key.range[1]) break;
      node = pair.value;
    } else if (isSeq(node)) {
      // The dash of an entry belongs to the entry.
      const index = node.items.findIndex((item) => offset < (item?.range?.[1] ?? 0));
      const entry = node.items[index];
      if (!isMap(entry) && !isSeq(entry)) break;
      const name = entryName(entry);
      // The names of tables and columns speak for themselves.
      if (name && ['schema', 'properties'].includes(steps.at(-1))) steps.pop();
      steps.push(name ?? `#${index + 1}`);
      if (offset < entry.range[0]) break;
      node = entry;
    } else {
      break;
    }
  }
  return steps.join(' / ');
}
