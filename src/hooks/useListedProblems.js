import { useMemo } from 'react';
import { useEditorStore } from '../store.js';
import { listedProblems } from '../lib/listedProblems.js';

/** The problems of the current document, see listedProblems. */
export function useListedProblems() {
  const yaml = useEditorStore((state) => state.yaml);
  const markers = useEditorStore((state) => state.markers);
  const hostProblems = useEditorStore((state) => state.hostProblems);
  return useMemo(() => listedProblems(yaml, markers, hostProblems), [yaml, markers, hostProblems]);
}
