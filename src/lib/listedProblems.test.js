import { describe, expect, it } from 'vitest';
import { listedProblems } from './listedProblems.js';

const yaml = `id: orders
status: made-up
schema:
  - name: orders
    unknown: x
`;
const marker = (message, line, column, length, more) => ({
  message, severity: 4, startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: column + length, ...more,
});
const missingDomain = marker('Missing property "domain".', 1, 1, 1);
const missingVersion = marker('Missing property "version".', 1, 1, 1);
const wrongStatus = marker('Value is not accepted. Valid values: "active".', 2, 9, 7);
const unknown = marker('Property unknown is not allowed.', 5, 5, 7);
const all = [missingDomain, missingVersion, wrongStatus, unknown];

const blocking = (hostProblem, markers = all) =>
  listedProblems(yaml, markers, [{ message: 'host', line: 1, blocksSaving: true, foundByEditor: true, ...hostProblem }])
    .filter((problem) => problem.blocksSaving)
    .map((problem) => problem.marker.message);

describe('listedProblems', () => {
  it('takes errors as blocking and warnings as not', () => {
    const problems = listedProblems(yaml, [wrongStatus, { ...unknown, severity: 8 }], []);
    expect(problems.map(({ place, blocksSaving }) => [place, blocksSaving])).toEqual([['status', false], ['orders / unknown', true]]);
  });

  it('marks exactly the problem of the editor that blocks according to the host', () => {
    expect(blocking({ path: '', property: 'domain' })).toEqual([missingDomain.message]);
    expect(blocking({ path: '/status' })).toEqual([wrongStatus.message]);
    expect(blocking({ path: '/schema/0', property: 'unknown' })).toEqual([unknown.message]);
  });

  it('adds a blocking problem that the editor does not show after all', () => {
    expect(blocking({ path: '', property: 'tenant' })).toEqual(['host']);
    expect(blocking({ path: '/status' }, [])).toEqual(['host']);
    expect(blocking({ path: '/status' }, [{ ...wrongStatus, owner: 'host' }])).toEqual(['host']);
  });

  it('ignores host problems that are markers already or do not block', () => {
    expect(blocking({ path: '/status', foundByEditor: false })).toEqual([]);
    expect(blocking({ path: '/status', blocksSaving: false })).toEqual([]);
  });
});
