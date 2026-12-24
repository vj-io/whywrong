import { describe, expect, it } from 'vitest';
import { answersOf, blocker, cellsFromScan, emptyCells } from './grid';

const full = () => emptyCells(10).map((c) => ({ ...c, text: '1/2' }));

describe('scan grid', () => {
  it('marks doubtful, missing and non-numeric cells for checking', () => {
    const cells = cellsFromScan([
      { q: 2, raw: '2/5', canonical: '2/5', confidence: 'low' },
      { q: 1, raw: '0.6', canonical: '3/5', confidence: 'high' },
      { q: 3, raw: '', canonical: null, confidence: 'unreadable' },
      { q: 4, raw: 'x', canonical: 'zz', confidence: 'high' },
      null,
    ], 5);
    expect(cells.map((c) => [c.text, c.check])).toEqual([['0.6', false], ['2/5', true], ['', true], ['', true], ['', true]]);
  });
  it('blocks until every cell is settled and the student is named', () => {
    expect(blocker(full(), 'R.K.')).toBeNull();
    expect(blocker(full(), '  ')).toMatch(/initials/);
    expect(blocker(emptyCells(10), 'R.K.')).toMatch(/10 questions/);
    expect(blocker(full().map((c, i) => ({ ...c, check: i === 0 })), 'R.K.')).toMatch(/Check 1 answer/);
    expect(blocker(full().map((c, i) => ({ ...c, text: i ? c.text : 'abc' })), 'R.K.')).toMatch(/1 question needs/);
  });
  it('allows at most four explicit blanks', () => {
    const blanks = (n: number) => full().map((c, i) => ({ ...c, blank: i < n }));
    expect(blocker(blanks(4), 'a')).toBeNull();
    expect(blocker(blanks(5), 'a')).toMatch(/At most 4/);
    expect(answersOf(blanks(2)).slice(0, 3)).toEqual([null, null, '1/2']);
  });
});
