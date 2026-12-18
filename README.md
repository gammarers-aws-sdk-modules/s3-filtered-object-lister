# S3 Filtered Object Lister

[![npm version](https://img.shields.io/npm/v/s3-filtered-object-lister?style=flat-square)](https://www.npmjs.com/package/s3-filtered-object-lister)
[![license](https://img.shields.io/npm/l/s3-filtered-object-lister?style=flat-square)](https://www.npmjs.com/package/s3-filtered-object-lister)
[![Node.js](https://img.shields.io/node/v/s3-filtered-object-lister?style=flat-square)](https://www.npmjs.com/package/s3-filtered-object-lister)
[![build](https://img.shields.io/github/actions/workflow/status/gammarers-aws-sdk-modules/s3-filtered-object-lister/build.yml?label=build&style=flat-square)](https://github.com/gammarers-aws-sdk-modules/s3-filtered-object-lister/actions/workflows/build.yml)

Lists S3 objects under a prefix and returns only the ones a caller-supplied function keeps. The function can read HeadObject metadata, such as an owner id, before it keeps an object.

## Features

- Keep or drop each listed object with a `select` function
- Read HeadObject metadata from that function
- Limit how many objects are returned and how many keys are read
- Continue a later call from the last key read
- Keep listed key order when HeadObject calls run together

## How it works

`list` sends `ListObjectsV2` for the bucket and optional prefix. `startAfter` is sent only on the first request of that call. Each later page sends `ContinuationToken` alone.

`select` receives one listed object and a `head` function. Call `head` to send `HeadObject`. Return `undefined` to drop the object. `head` resolves to `undefined` for HTTP 404, and throws HTTP 403 and any other HeadObject failure. Set `treatForbiddenAsMissing` to `true` to resolve HTTP 403 to `undefined`. A second `head` call for the same object reuses the first response.

The call stops when it has kept `maxResults` objects or counted `maxScanned` keys. Keys after that point on the page are not counted. `items` stay in listed key order. `scanned` is the number of keys counted, including keys `select` dropped.

`nextStartAfter` is set when the listing can continue. Pass it as `startAfter` on the next call. The value is the last key counted. `ListObjectsV2` `ContinuationToken` resumes at the next page, so a call that stops in the middle of a page cannot resume with that token. The resume value is an object key and is visible to the caller. Do not put secrets in object keys.

`ListObjectsV2` requires `s3:ListBucket`. `HeadObject` requires `s3:GetObject`. Without `s3:GetObject`, `HeadObject` returns 403 and `list` throws. Without `s3:ListBucket`, `HeadObject` on a key that does not exist also returns 403. Set `treatForbiddenAsMissing` to `true` when that 403 should resolve to `undefined`.

`ListObjectsV2` HTTP 400, including an invalid `startAfter`, is thrown as `S3FilteredObjectListerInvalidStartAfterError`. A limit that is not a positive integer, or a `pageSize` above 1000, is thrown as `S3FilteredObjectListerValidateError` before any request.

Retries and timeouts follow the `S3Client` passed to the constructor. This package does not retry a failed request. Pass `abortSignal` to stop the whole `list` call.

| Field | Meaning |
| --- | --- |
| `items` | Values `select` returned, in listed key order |
| `scanned` | Keys counted toward `maxScanned` |
| `nextStartAfter` | Last counted key when another call can continue. Absent when the listing is finished |

## Installation

### npm

```bash
npm install s3-filtered-object-lister
```

### yarn

```bash
yarn add s3-filtered-object-lister
```

### pnpm

```bash
pnpm add s3-filtered-object-lister
```

## Usage

Keep objects whose user metadata `owner` is `account-1`. S3 stores user metadata keys in lowercase. `new S3Client({})` takes the region from the environment.

```typescript
import { S3Client } from '@aws-sdk/client-s3';
import { S3FilteredObjectLister } from 's3-filtered-object-lister';

const lister = new S3FilteredObjectLister(new S3Client({}));
const owner = 'account-1';

const select = async (
  item: { Key?: string },
  head: () => Promise<{ Metadata?: Record<string, string>; ContentLength?: number } | undefined>,
) => {
  const object = await head();
  if (object?.Metadata?.owner !== owner || item.Key === undefined) {
    return undefined;
  }
  return {
    key: item.Key,
    size: object.ContentLength,
  };
};

const first = await lister.list({
  bucket: 'uploads',
  prefix: 'files/',
  maxResults: 50,
  maxScanned: 1000,
  select,
});

const second = first.nextStartAfter === undefined
  ? undefined
  : await lister.list({
    bucket: 'uploads',
    prefix: 'files/',
    startAfter: first.nextStartAfter,
    maxResults: 50,
    maxScanned: 1000,
    select,
  });
```

## Options

`S3FilteredObjectLister` sends `ListObjectsV2` and `HeadObject` with the `S3Client` passed to the constructor. `list` takes `FilteredListInput<T>`.

| Option | Type | Description |
| --- | --- | --- |
| `bucket` | `string` | Bucket to list |
| `prefix` | `string` | Optional key prefix |
| `startAfter` | `string` | Optional key from the previous `nextStartAfter` |
| `maxResults` | `number` | Maximum number of kept objects. Integer greater than or equal to 1 |
| `maxScanned` | `number` | Maximum number of keys to read. Integer greater than or equal to 1 |
| `pageSize` | `number` | Optional `ListObjectsV2` page size. Defaults to `maxResults`. Integer from 1 through 1000. Set this when `maxResults` is greater than 1000 |
| `select` | `FilteredListSelect<T>` | Builds one kept value, or returns `undefined` to drop the object |
| `concurrency` | `number` | Optional number of objects to read at once. Defaults to 8. Integer greater than or equal to 1 |
| `treatForbiddenAsMissing` | `boolean` | Optional. When `true`, HeadObject 403 resolves to `undefined`. Defaults to `false`, so 403 throws |
| `abortSignal` | `AbortSignal` | Optional. Aborts `ListObjectsV2` and `HeadObject` for this call |

## Requirements

- Node.js >= 20

## License

This project is licensed under the Apache-2.0 License.
