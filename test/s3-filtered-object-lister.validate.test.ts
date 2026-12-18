import { S3FilteredObjectListerValidateError } from '../src';
import { resolveListLimits, type ListLimitsInput } from '../src/core/validate-list-input';

describe('list limits', () => {
  test.each<{
    readonly input: ListLimitsInput;
    readonly message: string;
  }>([
    {
      input: { maxResults: 0, maxScanned: 1 },
      message: 'maxResults must be an integer greater than or equal to 1',
    },
    {
      input: { maxResults: 1.5, maxScanned: 1 },
      message: 'maxResults must be an integer greater than or equal to 1',
    },
    {
      input: { maxResults: 1, maxScanned: 0 },
      message: 'maxScanned must be an integer greater than or equal to 1',
    },
    {
      input: { maxResults: 1, maxScanned: 1.2 },
      message: 'maxScanned must be an integer greater than or equal to 1',
    },
    {
      input: { maxResults: 1001, maxScanned: 1 },
      message: 'pageSize must be an integer greater than or equal to 1 and less than or equal to 1000',
    },
    {
      input: { maxResults: 1, maxScanned: 1, pageSize: 0 },
      message: 'pageSize must be an integer greater than or equal to 1 and less than or equal to 1000',
    },
    {
      input: { maxResults: 1, maxScanned: 1, pageSize: 1001 },
      message: 'pageSize must be an integer greater than or equal to 1 and less than or equal to 1000',
    },
    {
      input: { maxResults: 1, maxScanned: 1, pageSize: 1.5 },
      message: 'pageSize must be an integer greater than or equal to 1 and less than or equal to 1000',
    },
    {
      input: { maxResults: 1, maxScanned: 1, concurrency: 0 },
      message: 'concurrency must be an integer greater than or equal to 1',
    },
    {
      input: { maxResults: 1, maxScanned: 1, concurrency: 1.5 },
      message: 'concurrency must be an integer greater than or equal to 1',
    },
  ])('rejects $message', ({ input, message }) => {
    expect(() => resolveListLimits(input)).toThrow(S3FilteredObjectListerValidateError);
    expect(() => resolveListLimits(input)).toThrow(message);
  });

  test.each<{
    readonly input: ListLimitsInput;
    readonly pageSize: number;
    readonly concurrency: number;
  }>([
    { input: { maxResults: 2, maxScanned: 3 }, pageSize: 2, concurrency: 8 },
    { input: { maxResults: 1, maxScanned: 1 }, pageSize: 1, concurrency: 8 },
    { input: { maxResults: 5, maxScanned: 5, pageSize: 2 }, pageSize: 2, concurrency: 8 },
    { input: { maxResults: 5, maxScanned: 5, pageSize: 1000 }, pageSize: 1000, concurrency: 8 },
    { input: { maxResults: 5, maxScanned: 5, pageSize: 4, concurrency: 3 }, pageSize: 4, concurrency: 3 },
  ])('resolves pageSize $pageSize and concurrency $concurrency', ({ input, pageSize, concurrency }) => {
    expect(resolveListLimits(input)).toEqual({ pageSize, concurrency });
  });
});
