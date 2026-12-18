import {
  AccessDenied,
  HeadObjectCommand,
  ListObjectsV2Command,
  NotFound,
  S3Client,
  type HeadObjectCommandOutput,
  type _Object,
} from '@aws-sdk/client-s3';
import { mockClient } from 'aws-sdk-client-mock';
import 'aws-sdk-client-mock-jest';
import {
  S3FilteredObjectLister,
  S3FilteredObjectListerError,
  S3FilteredObjectListerInvalidStartAfterError,
  S3FilteredObjectListerValidateError,
  type FilteredListInput,
} from '../src';

const s3Mock = mockClient(S3Client);

const bucket = 'uploads';

const lister = new S3FilteredObjectLister(new S3Client({}));

const keepKey = async (item: _Object): Promise<string | undefined> => item.Key;

const keepKeyWhenHeaded = async (
  item: _Object,
  head: () => Promise<HeadObjectCommandOutput | undefined>,
): Promise<string | undefined> => {
  const headed = await head();
  if (headed === undefined) {
    return undefined;
  }
  return item.Key;
};

const inputFor = <T>(
  select: FilteredListInput<T>['select'],
  overrides: Partial<Omit<FilteredListInput<T>, 'select' | 'bucket'>> = {},
): FilteredListInput<T> => ({
  bucket,
  maxResults: 10,
  maxScanned: 10,
  select,
  ...overrides,
});

const page = (
  keys: readonly (string | undefined)[],
  truncated: 'complete' | 'truncated' = 'complete',
  token?: string,
) => ({
  Contents: keys.map((key) => (key === undefined ? {} : { Key: key })),
  IsTruncated: truncated === 'truncated',
  ...(token !== undefined ? { NextContinuationToken: token } : {}),
});

const listInputs = () => s3Mock.commandCalls(ListObjectsV2Command).map((call) => call.args[0].input);

const headKeys = () => s3Mock.commandCalls(HeadObjectCommand).map((call) => call.args[0].input.Key);

beforeEach(() => {
  s3Mock.reset();
});

describe('S3FilteredObjectLister', () => {
  test('stops mid-page and resumes with StartAfter alone', async () => {
    s3Mock.on(ListObjectsV2Command).callsFake((request: { StartAfter?: string }) => {
      if (request.StartAfter === 'b') {
        return page(['c', 'd']);
      }
      return page(['a', 'b', 'c', 'd'], 'truncated', 'token-1');
    });
    s3Mock.on(HeadObjectCommand).resolves({});

    const first = await lister.list(inputFor(keepKeyWhenHeaded, {
      maxResults: 2,
      concurrency: 2,
    }));

    expect(first).toEqual({ items: ['a', 'b'], scanned: 2, nextStartAfter: 'b' });
    expect(headKeys()).toEqual(['a', 'b']);
    expect(listInputs()).toEqual([{
      Bucket: bucket,
      MaxKeys: 2,
    }]);

    const second = await lister.list(inputFor(keepKeyWhenHeaded, {
      maxResults: 2,
      concurrency: 2,
      startAfter: first.nextStartAfter,
    }));

    expect(second.items).toEqual(['c', 'd']);
    expect(second.nextStartAfter).toBeUndefined();
    expect(listInputs()[1]).toEqual({
      Bucket: bucket,
      MaxKeys: 2,
      StartAfter: 'b',
    });
    expect(listInputs()[1]).not.toHaveProperty('ContinuationToken');
  });

  test('sends ContinuationToken on the next page and not StartAfter', async () => {
    s3Mock.on(ListObjectsV2Command)
      .resolvesOnce(page(['a', 'b'], 'truncated', 'token-1'))
      .resolvesOnce(page(['c']));
    s3Mock.on(HeadObjectCommand).resolves({});

    const result = await lister.list(inputFor(keepKeyWhenHeaded, {
      prefix: 'owners/',
      startAfter: 'seed',
      pageSize: 2,
      concurrency: 2,
    }));

    expect(result).toEqual({ items: ['a', 'b', 'c'], scanned: 3 });
    expect(listInputs()).toEqual([
      {
        Bucket: bucket,
        Prefix: 'owners/',
        MaxKeys: 2,
        StartAfter: 'seed',
      },
      {
        Bucket: bucket,
        Prefix: 'owners/',
        MaxKeys: 2,
        ContinuationToken: 'token-1',
      },
    ]);
  });

  test('returns a resume key when the scan limit matches nothing', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a', 'b', 'c'], 'truncated', 'token-1'));

    const result = await lister.list(inputFor(async () => undefined, {
      maxResults: 5,
      maxScanned: 2,
      concurrency: 1,
    }));

    expect(result).toEqual({ items: [], scanned: 2, nextStartAfter: 'b' });
    expect(s3Mock).toHaveReceivedCommandTimes(ListObjectsV2Command, 1);
    expect(s3Mock).not.toHaveReceivedCommand(HeadObjectCommand);
  });

  test('omits nextStartAfter when the last page is consumed', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a', 'b']));
    s3Mock.on(HeadObjectCommand).resolves({});

    const result = await lister.list(inputFor(keepKey, { maxResults: 2, maxScanned: 2 }));

    expect(result).toEqual({ items: ['a', 'b'], scanned: 2 });
    expect(result.nextStartAfter).toBeUndefined();
  });

  test('returns the last key when the result limit ends a truncated page', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a'], 'truncated', 'token-1'));

    const result = await lister.list(inputFor(keepKey, { maxResults: 1, maxScanned: 5 }));

    expect(result).toEqual({ items: ['a'], scanned: 1, nextStartAfter: 'a' });
    expect(s3Mock).toHaveReceivedCommandTimes(ListObjectsV2Command, 1);
  });

  test('returns the last key when a truncated page has no continuation token', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a'], 'truncated'));

    const result = await lister.list(inputFor(keepKey));

    expect(result).toEqual({ items: ['a'], scanned: 1, nextStartAfter: 'a' });
  });

  test('returns an empty page without a resume key', async () => {
    s3Mock.on(ListObjectsV2Command).resolves({});

    const result = await lister.list(inputFor(keepKey));

    expect(result).toEqual({ items: [], scanned: 0 });
  });

  test('ignores listed objects that have no key', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a', undefined, 'b']));

    const result = await lister.list(inputFor(keepKey));

    expect(result).toEqual({ items: ['a', 'b'], scanned: 2 });
  });

  test('skips HeadObject 404 and keeps later keys in order', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['missing', 'kept']));
    s3Mock.on(HeadObjectCommand).callsFake((request: { Key?: string }) => {
      if (request.Key === 'missing') {
        throw new NotFound({ message: 'Not Found', $metadata: { httpStatusCode: 404 } });
      }
      return {};
    });

    const result = await lister.list(inputFor(keepKeyWhenHeaded, { concurrency: 2 }));

    expect(result).toEqual({ items: ['kept'], scanned: 2 });
  });

  test('throws HeadObject 403', async () => {
    const denied = new AccessDenied({ message: 'Access Denied', $metadata: { httpStatusCode: 403 } });
    s3Mock.on(ListObjectsV2Command).resolves(page(['hidden']));
    s3Mock.on(HeadObjectCommand).rejects(denied);

    await expect(lister.list(inputFor(keepKeyWhenHeaded))).rejects.toBe(denied);
  });

  test('skips HeadObject 403 when treatForbiddenAsMissing is true', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['hidden', 'kept']));
    s3Mock.on(HeadObjectCommand).callsFake((request: { Key?: string }) => {
      if (request.Key === 'hidden') {
        throw new AccessDenied({ message: 'Access Denied', $metadata: { httpStatusCode: 403 } });
      }
      return {};
    });

    const result = await lister.list(inputFor(keepKeyWhenHeaded, {
      concurrency: 2,
      treatForbiddenAsMissing: true,
    }));

    expect(result).toEqual({ items: ['kept'], scanned: 2 });
  });

  test('keeps an object when select accepts a missing head', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['missing']));
    s3Mock.on(HeadObjectCommand).rejects(new NotFound({
      message: 'Not Found',
      $metadata: { httpStatusCode: 404 },
    }));

    const result = await lister.list(inputFor(async (item, head) => {
      await head();
      return item.Key;
    }));

    expect(result.items).toEqual(['missing']);
  });

  test('calls HeadObject once when select asks twice', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a']));
    s3Mock.on(HeadObjectCommand).resolves({ Metadata: { owner: 'ada' } });

    const result = await lister.list(inputFor(async (item, head) => {
      const first = await head();
      const second = await head();
      return `${item.Key}:${first?.Metadata?.owner}:${second?.Metadata?.owner}`;
    }));

    expect(result.items).toEqual(['a:ada:ada']);
    expect(s3Mock).toHaveReceivedCommandTimes(HeadObjectCommand, 1);
  });

  test('throws HeadObject failures other than 404', async () => {
    const failure = Object.assign(new Error('unavailable'), {
      name: 'InternalError',
      $metadata: { httpStatusCode: 500 },
    });
    s3Mock.on(ListObjectsV2Command).resolves(page(['a']));
    s3Mock.on(HeadObjectCommand).rejects(failure);

    await expect(lister.list(inputFor(keepKeyWhenHeaded))).rejects.toBe(failure);
  });

  test('keeps listed order when later heads finish first', async () => {
    s3Mock.on(ListObjectsV2Command).resolves(page(['a', 'b', 'c']));
    s3Mock.on(HeadObjectCommand).callsFake(async (request: { Key?: string }) => {
      const delay = request.Key === 'a' ? 30 : 0;
      await new Promise<void>((resolve) => {
        setTimeout(resolve, delay);
      });
      return {};
    });

    const result = await lister.list(inputFor(keepKeyWhenHeaded, { concurrency: 3 }));

    expect(result.items).toEqual(['a', 'b', 'c']);
  });

  test('wraps ListObjectsV2 400 and rethrows other list failures', async () => {
    const badRequest = Object.assign(new Error('bad start'), { $metadata: { httpStatusCode: 400 } });
    s3Mock.on(ListObjectsV2Command).rejects(badRequest);

    const rejected = lister.list(inputFor(keepKey, { startAfter: 'not-a-key' }));
    await expect(rejected).rejects.toBeInstanceOf(S3FilteredObjectListerInvalidStartAfterError);
    await expect(rejected).rejects.toBeInstanceOf(S3FilteredObjectListerError);
    await expect(rejected).rejects.toMatchObject({
      message: 'ListObjectsV2 failed with status 400',
      cause: badRequest,
    });

    const unavailable = Object.assign(new Error('down'), { $metadata: { httpStatusCode: 500 } });
    s3Mock.on(ListObjectsV2Command).rejects(unavailable);
    await expect(lister.list(inputFor(keepKey))).rejects.toBe(unavailable);
  });

  test('rejects a limit that is not a positive integer', async () => {
    await expect(lister.list(inputFor(keepKey, { maxResults: 0 }))).rejects.toBeInstanceOf(
      S3FilteredObjectListerValidateError,
    );
    expect(s3Mock).not.toHaveReceivedCommand(ListObjectsV2Command);
  });

  test('propagates a select failure', async () => {
    const failure = new Error('select failed');
    s3Mock.on(ListObjectsV2Command).resolves(page(['a']));

    await expect(lister.list(inputFor(async () => {
      throw failure;
    }))).rejects.toBe(failure);
  });

  test('stops when abortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    s3Mock.on(ListObjectsV2Command).resolves(page(['a']));

    await expect(lister.list(inputFor(keepKey, { abortSignal: controller.signal }))).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(s3Mock).not.toHaveReceivedCommand(ListObjectsV2Command);
  });

  test('lists when abortSignal is present and not aborted', async () => {
    const controller = new AbortController();
    s3Mock.on(ListObjectsV2Command).resolves(page(['a']));

    const result = await lister.list(inputFor(keepKey, { abortSignal: controller.signal }));

    expect(result.items).toEqual(['a']);
  });
});
