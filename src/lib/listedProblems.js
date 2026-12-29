import { locate } from './problemPlace.js';

// Monaco's MarkerSeverity.Error, without loading Monaco for it.
const ERROR = 8;

/**
 * All problems of the document for the Validation tab: `{ marker, place, blocksSaving }`. An error
 * blocks saving, a warning doesn't. A schema violation is a warning to the editor, but the host may
 * know that it refuses the document because of it (`foundByEditor`): then the editor's own problem
 * becomes an error. If the editor doesn't show it after all, the host's is added.
 */
export function listedProblems(yaml, markers, hostProblems) {
  const located = locate(yaml, markers);
  const problems = markers.map((marker, index) => ({ marker, ...located[index], blocksSaving: marker.severity === ERROR }));
  for (const hostProblem of hostProblems) {
    if (!hostProblem.foundByEditor || hostProblem.blocksSaving === false) continue;
    const same = problems.filter((problem) => isSame(problem, hostProblem));
    if (same.length > 0) {
      same.forEach((problem) => { problem.blocksSaving = true; });
    } else {
      const line = hostProblem.line || 1;
      const marker = { message: hostProblem.message, startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: 1 };
      problems.push({ marker, place: '', path: hostProblem.path, blocksSaving: true });
    }
  }
  return problems.map(({ marker, place, blocksSaving }) => ({ marker, place, blocksSaving }));
}

function isSame({ marker, path }, { path: hostPath = '', property }) {
  if (marker.owner === 'host') return false;
  if (!property) return path === hostPath;
  // Marked at the object that lacks the property, or at the property that is not allowed.
  return path === `${hostPath}/${property}` || (path === hostPath && marker.message.includes(`"${property}"`));
}
