import { isListBudgetExhausted, nextStartAfterFor, shouldReadNextPage } from '../src/core/list-stop';

describe('list budget', () => {
  test.each([
    { scanned: 0, maxScanned: 2, resultCount: 0, maxResults: 2, expected: false },
    { scanned: 2, maxScanned: 2, resultCount: 0, maxResults: 5, expected: true },
    { scanned: 1, maxScanned: 5, resultCount: 2, maxResults: 2, expected: true },
    { scanned: 3, maxScanned: 2, resultCount: 3, maxResults: 2, expected: true },
  ])('scanned $scanned/$maxScanned and kept $resultCount/$maxResults is exhausted=$expected', (progress) => {
    const { expected, ...rest } = progress;
    expect(isListBudgetExhausted(rest)).toBe(expected);
  });
});

describe('next start after', () => {
  test.each([
    {
      lastKey: undefined,
      stoppedBeforePageEnd: true,
      pageTruncated: true,
      expected: undefined,
    },
    {
      lastKey: 'b',
      stoppedBeforePageEnd: true,
      pageTruncated: false,
      expected: 'b',
    },
    {
      lastKey: 'b',
      stoppedBeforePageEnd: false,
      pageTruncated: true,
      expected: 'b',
    },
    {
      lastKey: 'b',
      stoppedBeforePageEnd: true,
      pageTruncated: true,
      expected: 'b',
    },
    {
      lastKey: 'b',
      stoppedBeforePageEnd: false,
      pageTruncated: false,
      expected: undefined,
    },
  ])('last=$lastKey mid=$stoppedBeforePageEnd truncated=$pageTruncated', (page) => {
    const { expected, ...rest } = page;
    expect(nextStartAfterFor(rest)).toBe(expected);
  });
});

describe('next page', () => {
  test.each([
    { pageTruncated: true, hasContinuationToken: true, expected: true },
    { pageTruncated: true, hasContinuationToken: false, expected: false },
    { pageTruncated: false, hasContinuationToken: true, expected: false },
    { pageTruncated: false, hasContinuationToken: false, expected: false },
  ])('truncated=$pageTruncated token=$hasContinuationToken', (page) => {
    const { expected, ...rest } = page;
    expect(shouldReadNextPage(rest)).toBe(expected);
  });
});
