import {
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
  type HeadObjectCommandOutput,
  type _Object,
} from '@aws-sdk/client-s3';
import { S3FilteredObjectListerInvalidStartAfterError } from './core/errors';
import { isListBudgetExhausted, nextStartAfterFor, shouldReadNextPage } from './core/list-stop';
import { isAbsentHead, isForbiddenHead, isListBadRequest } from './core/s3-error';
import { resolveListLimits } from './core/validate-list-input';

/**
 * One object summary from `ListObjectsV2` that has a key.
 */
type KeyedObject = _Object & { readonly Key: string };

/**
 * Builds one kept value from a listed object.
 * Call `head` to read `HeadObject`. A missing object (404) resolves to `undefined`. 403 throws unless `treatForbiddenAsMissing` is true.
 * Return `undefined` to drop the object.
 */
export type FilteredListSelect<T> = (
  item: _Object,
  head: () => Promise<HeadObjectCommandOutput | undefined>,
) => Promise<T | undefined>;

/**
 * Bounds and the predicate for one filtered listing.
 */
export interface FilteredListInput<T> {
  /**
   * Bucket to list.
   */
  readonly bucket: string;
  /**
   * Optional key prefix.
   */
  readonly prefix?: string;
  /**
   * Key returned as `nextStartAfter` by the previous call.
   */
  readonly startAfter?: string;
  /**
   * Maximum number of kept objects.
   */
  readonly maxResults: number;
  /**
   * Maximum number of listed keys to read.
   */
  readonly maxScanned: number;
  /**
   * `ListObjectsV2` page size. Defaults to `maxResults`.
   */
  readonly pageSize?: number;
  /**
   * Builds one kept value, or returns `undefined` to drop the object.
   */
  readonly select: FilteredListSelect<T>;
  /**
   * How many objects to read at once. Defaults to 8.
   */
  readonly concurrency?: number;
  /**
   * When true, HeadObject 403 resolves to `undefined` like a missing object.
   * Use this when the role lacks `s3:ListBucket` and a missing key returns 403.
   */
  readonly treatForbiddenAsMissing?: boolean;
  /**
   * Stops `ListObjectsV2` and `HeadObject` when the caller aborts this call.
   */
  readonly abortSignal?: AbortSignal;
}

/**
 * Objects kept from one call, in listed key order.
 */
export interface FilteredListResult<T> {
  /**
   * Values `select` returned, in listed key order.
   */
  readonly items: readonly T[];
  /**
   * Keys counted toward `maxScanned`.
   */
  readonly scanned: number;
  /**
   * Present when another call can continue after the last key read.
   */
  readonly nextStartAfter?: string;
}

interface ListedPage {
  readonly keys: readonly KeyedObject[];
  readonly truncated: boolean;
  readonly continuationToken: string | undefined;
}

interface PageConsumption {
  readonly scanned: number;
  readonly lastKey: string | undefined;
  readonly stoppedBeforePageEnd: boolean;
}

interface ListRequest {
  readonly bucket: string;
  readonly prefix: string | undefined;
  readonly pageSize: number;
  readonly startAfter: string | undefined;
  readonly continuationToken: string | undefined;
  readonly first: boolean;
  readonly abortSignal: AbortSignal | undefined;
}

/**
 * SDK send options. Omit the object when the caller did not pass a signal.
 */
const sendOptions = (abortSignal: AbortSignal | undefined): { readonly abortSignal: AbortSignal } | undefined =>
  abortSignal === undefined ? undefined : { abortSignal };

/**
 * Stops before the next S3 request when the caller already aborted.
 */
const ensureNotAborted = (abortSignal: AbortSignal | undefined): void => {
  if (abortSignal === undefined || abortSignal.aborted !== true) {
    return;
  }
  throw abortSignal.reason;
};

/**
 * `ListObjectsV2` can return a summary with no key. Those entries are skipped.
 */
const hasKey = (item: _Object): item is KeyedObject => typeof item.Key === 'string';

/**
 * Builds the public result. `nextStartAfter` is omitted when the listing is finished.
 */
const listResult = <T>(
  items: readonly T[],
  scanned: number,
  nextStartAfter: string | undefined,
): FilteredListResult<T> => ({
  items,
  scanned,
  ...(nextStartAfter !== undefined ? { nextStartAfter } : {}),
});

/**
 * Lists a prefix and keeps the objects `select` returns.
 * `StartAfter` is sent only on the first `ListObjectsV2`. Later pages use `ContinuationToken`.
 */
export class S3FilteredObjectLister {
  /**
   * Sends `ListObjectsV2` and `HeadObject` with the given client.
   */
  constructor(private readonly client: S3Client) {}

  /**
   * Reads keys until `maxResults` or `maxScanned` is reached, or the prefix is exhausted.
   * @throws S3FilteredObjectListerValidateError when a limit is not a positive integer, or `pageSize` is above 1000.
   * @throws S3FilteredObjectListerInvalidStartAfterError when `ListObjectsV2` returns HTTP 400.
   * @throws the `HeadObject` SDK error when the status is not 404. HTTP 403 is thrown unless `treatForbiddenAsMissing` is true.
   * @throws the abort error from the SDK when `abortSignal` is aborted.
   * @returns kept values, the scanned count, and a resume key when another call can continue.
   */
  public async list<T>(input: FilteredListInput<T>): Promise<FilteredListResult<T>> {
    const limits = resolveListLimits(input);
    const items: T[] = [];
    let scanned = 0;
    let first = true;
    let continuationToken: string | undefined;
    let page!: ListedPage;
    let consumed!: PageConsumption;

    do {
      // A continuation token cannot resume mid-page, so the two cursors are never sent together.
      page = await this.readPage({
        bucket: input.bucket,
        prefix: input.prefix,
        pageSize: limits.pageSize,
        startAfter: input.startAfter,
        continuationToken,
        first,
        abortSignal: input.abortSignal,
      });
      first = false;
      consumed = await this.consumePage(input, limits.concurrency, page.keys, items, scanned);
      scanned = consumed.scanned;
      if (isListBudgetExhausted({
        scanned,
        maxScanned: input.maxScanned,
        resultCount: items.length,
        maxResults: input.maxResults,
      })) {
        return listResult(items, scanned, nextStartAfterFor({
          lastKey: consumed.lastKey,
          stoppedBeforePageEnd: consumed.stoppedBeforePageEnd,
          pageTruncated: page.truncated,
        }));
      }
      continuationToken = page.continuationToken;
    } while (shouldReadNextPage({
      pageTruncated: page.truncated,
      hasContinuationToken: continuationToken !== undefined,
    }));

    return listResult(items, scanned, nextStartAfterFor({
      lastKey: consumed.lastKey,
      stoppedBeforePageEnd: false,
      pageTruncated: page.truncated,
    }));
  }

  /**
   * Reads one `ListObjectsV2` page. HTTP 400 becomes `S3FilteredObjectListerInvalidStartAfterError`.
   */
  private async readPage(request: ListRequest): Promise<ListedPage> {
    ensureNotAborted(request.abortSignal);
    try {
      const output = await this.client.send(new ListObjectsV2Command({
        Bucket: request.bucket,
        MaxKeys: request.pageSize,
        ...(request.prefix !== undefined ? { Prefix: request.prefix } : {}),
        ...(request.first && request.startAfter !== undefined ? { StartAfter: request.startAfter } : {}),
        ...(!request.first && request.continuationToken !== undefined
          ? { ContinuationToken: request.continuationToken }
          : {}),
      }), sendOptions(request.abortSignal));
      return {
        keys: (output.Contents ?? []).filter(hasKey),
        truncated: output.IsTruncated === true,
        continuationToken: output.NextContinuationToken,
      };
    } catch (error: unknown) {
      if (isListBadRequest(error)) {
        throw new S3FilteredObjectListerInvalidStartAfterError(error);
      }
      throw error;
    }
  }

  /**
   * Applies `select` to a page. A batch is headed together, then accepted in key order.
   * Keys after the one that fills the budget are not counted.
   */
  private async consumePage<T>(
    input: FilteredListInput<T>,
    concurrency: number,
    keys: readonly KeyedObject[],
    items: T[],
    scannedStart: number,
  ): Promise<PageConsumption> {
    let scanned = scannedStart;
    let index = 0;
    let lastKey: string | undefined;

    while (index < keys.length) {
      const room = input.maxScanned - scanned;
      const batch = keys.slice(index, index + Math.min(concurrency, room));
      const selected = await Promise.all(batch.map(async (item) => this.readSelection(input, item)));

      for (let offset = 0; offset < batch.length; offset += 1) {
        const item = batch[offset];
        scanned += 1;
        lastKey = item.Key;
        const value = selected[offset];
        if (value !== undefined) {
          items.push(value);
        }
        if (isListBudgetExhausted({
          scanned,
          maxScanned: input.maxScanned,
          resultCount: items.length,
          maxResults: input.maxResults,
        })) {
          return {
            scanned,
            lastKey,
            stoppedBeforePageEnd: index + offset + 1 < keys.length,
          };
        }
      }

      index += batch.length;
    }

    return {
      scanned,
      lastKey,
      stoppedBeforePageEnd: false,
    };
  }

  /**
   * Calls `select` for one key. A second `head` reuses the first `HeadObject` response.
   */
  private async readSelection<T>(
    input: FilteredListInput<T>,
    item: KeyedObject,
  ): Promise<T | undefined> {
    let headed: Promise<HeadObjectCommandOutput | undefined> | undefined;
    const head = (): Promise<HeadObjectCommandOutput | undefined> => {
      headed ??= this.readHead(input, item.Key);
      return headed;
    };
    return input.select(item, head);
  }

  /**
   * 404 is an absent object. 403 is absent only when `treatForbiddenAsMissing` is true.
   * Other HeadObject failures propagate.
   */
  private async readHead<T>(
    input: FilteredListInput<T>,
    key: string,
  ): Promise<HeadObjectCommandOutput | undefined> {
    ensureNotAborted(input.abortSignal);
    try {
      return await this.client.send(new HeadObjectCommand({
        Bucket: input.bucket,
        Key: key,
      }), sendOptions(input.abortSignal));
    } catch (error: unknown) {
      if (isAbsentHead(error)) {
        return undefined;
      }
      if (input.treatForbiddenAsMissing === true && isForbiddenHead(error)) {
        return undefined;
      }
      throw error;
    }
  }
}
