/**
 * Store slice holding the problems of the document that only the host can find, such as tags the
 * organization doesn't manage. The editor POSTs `{ yaml }` to `editorConfig.problems.url` and gets
 * back `{ problems: [{ message, line, path, property, blocksSaving, foundByEditor }] }`, with lines
 * counted from 1. See CONFIGURATION.md for the optional ones.
 *
 * The previous problems stay in place while a check runs, so the count does not flicker on every
 * edit. They are cleared when a check fails: they might be fixed already. A response that arrives
 * after a newer check was started is dropped. Mixed into both the standalone and embedded stores.
 */
export function createHostProblemsSlice(set, get) {
  let generation = 0;

  return {
    hostProblems: [],

    refreshHostProblems: async () => {
      const url = get().editorConfig?.problems?.url;
      if (!url) return;

      const gen = ++generation;
      let hostProblems = [];
      try {
        hostProblems = await fetchHostProblems(url, get().yaml);
      } catch (error) {
        console.error('Failed to fetch the problems found by the host:', error);
      }
      if (gen === generation) set({ hostProblems });
    },
  };
}

export async function fetchHostProblems(url, yaml) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ yaml }),
  });
  if (!response.ok) {
    throw new Error(`Problems fetch failed: ${response.status} ${response.statusText}`);
  }
  const data = await response.json();
  return data?.problems || [];
}

/**
 * Monaco markers for the host's problems, each spanning the text of its line. The document may
 * have become shorter since it was checked, so a line past its end moves to the last one. Problems
 * that the editor finds too are marked already, see listedProblems.
 */
export function toHostMarkers(problems, model, severities) {
  return problems.filter((problem) => !problem.foundByEditor).map(({ message, line, blocksSaving }) => {
    const lineNumber = Math.min(Math.max(line || 1, 1), model.getLineCount());
    return {
      severity: blocksSaving === false ? severities.Warning : severities.Error,
      message,
      startLineNumber: lineNumber,
      startColumn: model.getLineFirstNonWhitespaceColumn(lineNumber) || 1,
      endLineNumber: lineNumber,
      endColumn: model.getLineMaxColumn(lineNumber),
    };
  });
}
