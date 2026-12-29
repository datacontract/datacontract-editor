import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHostProblemsSlice, toHostMarkers } from './hostProblemsSlice.js';

function makeStore(editorConfig, yaml = 'id: orders') {
  let state = { editorConfig, yaml };
  const get = () => state;
  const set = (partial) => {
    state = { ...state, ...(typeof partial === 'function' ? partial(state) : partial) };
  };
  Object.assign(state, createHostProblemsSlice(set, get));
  return { get };
}

const answer = (problems) => ({ ok: true, json: async () => ({ problems }) });
const problem = { message: "The tag 'x' is not a managed tag.", line: 3 };

describe('hostProblemsSlice', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks nothing without problems.url', async () => {
    const { get } = makeStore({});
    await get().refreshHostProblems();
    expect(fetch).not.toHaveBeenCalled();
    expect(get().hostProblems).toEqual([]);
  });

  it('posts the document and keeps the problems of the answer', async () => {
    fetch.mockResolvedValue(answer([problem]));
    const { get } = makeStore({ problems: { url: '/org/problems' } });
    await get().refreshHostProblems();
    expect(fetch.mock.calls[0][0]).toBe('/org/problems');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ yaml: 'id: orders' });
    expect(get().hostProblems).toEqual([problem]);
  });

  it('clears the problems when a check fails', async () => {
    fetch.mockResolvedValueOnce(answer([problem])).mockResolvedValueOnce({ ok: false, status: 500, statusText: 'x' });
    const { get } = makeStore({ problems: { url: '/org/problems' } });
    await get().refreshHostProblems();
    await get().refreshHostProblems();
    expect(get().hostProblems).toEqual([]);
  });

  it('drops an answer that arrives after a newer check', async () => {
    let answerFirst;
    fetch.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; })).mockResolvedValueOnce(answer([]));
    const { get } = makeStore({ problems: { url: '/org/problems' } });
    const first = get().refreshHostProblems();
    await get().refreshHostProblems();
    answerFirst(answer([problem]));
    await first;
    expect(get().hostProblems).toEqual([]);
  });
});

describe('toHostMarkers', () => {
  const lines = ['tags:', '  - x'];
  const model = {
    getLineCount: () => lines.length,
    getLineFirstNonWhitespaceColumn: (n) => lines[n - 1].search(/\S/) + 1,
    getLineMaxColumn: (n) => lines[n - 1].length + 1,
  };

  it('marks the text of the line', () => {
    expect(toHostMarkers([{ message: 'm', line: 2 }], model, { Error: 8, Warning: 4 })).toEqual([
      { severity: 8, message: 'm', startLineNumber: 2, startColumn: 3, endLineNumber: 2, endColumn: 6 },
    ]);
  });

  it('moves a line past the end to the last one, and a missing line to the first', () => {
    const markers = toHostMarkers([{ message: 'm', line: 9 }, { message: 'm' }], model, { Error: 8, Warning: 4 });
    expect(markers.map((marker) => marker.startLineNumber)).toEqual([2, 1]);
  });

  it('shows what does not block saving as a warning, and leaves out what the editor finds itself', () => {
    const problems = [{ message: 'a', blocksSaving: false }, { message: 'b', blocksSaving: true }, { message: 'c', foundByEditor: true }];
    expect(toHostMarkers(problems, model, { Error: 8, Warning: 4 }).map(({ message, severity }) => [message, severity])).toEqual([['a', 4], ['b', 8]]);
  });
});
