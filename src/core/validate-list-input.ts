import { S3FilteredObjectListerValidateError } from './errors';

/**
 * `ListObjectsV2` rejects `MaxKeys` above this.
 */
const MAX_PAGE_SIZE = 1000;

/**
 * Parallel reads when `concurrency` is omitted.
 * A fixed count keeps a large page from opening one request per key.
 */
const DEFAULT_CONCURRENCY = 8;

/**
 * Limits `list` accepts before `pageSize` and `concurrency` are resolved.
 */
export interface ListLimitsInput {
  readonly maxResults: number;
  readonly maxScanned: number;
  readonly pageSize?: number;
  readonly concurrency?: number;
}

/**
 * Page size and parallelism after omitted values are filled in.
 */
export interface ListLimits {
  readonly pageSize: number;
  readonly concurrency: number;
}

/**
 * A limit S3 and this package can apply.
 */
const isPositiveInteger = (value: number): boolean => Number.isInteger(value) && value >= 1;

/**
 * Resolves `pageSize` and `concurrency` and rejects limits S3 cannot apply.
 * An omitted `pageSize` uses `maxResults`, then the same upper bound.
 * An omitted `concurrency` is 8.
 */
export const resolveListLimits = (input: ListLimitsInput): ListLimits => {
  if (!isPositiveInteger(input.maxResults)) {
    throw new S3FilteredObjectListerValidateError(
      'maxResults must be an integer greater than or equal to 1',
    );
  }
  if (!isPositiveInteger(input.maxScanned)) {
    throw new S3FilteredObjectListerValidateError(
      'maxScanned must be an integer greater than or equal to 1',
    );
  }
  const pageSize = input.pageSize ?? input.maxResults;
  if (!isPositiveInteger(pageSize) || pageSize > MAX_PAGE_SIZE) {
    throw new S3FilteredObjectListerValidateError(
      'pageSize must be an integer greater than or equal to 1 and less than or equal to 1000',
    );
  }
  const concurrency = input.concurrency ?? DEFAULT_CONCURRENCY;
  if (!isPositiveInteger(concurrency)) {
    throw new S3FilteredObjectListerValidateError(
      'concurrency must be an integer greater than or equal to 1',
    );
  }
  return { pageSize, concurrency };
};
