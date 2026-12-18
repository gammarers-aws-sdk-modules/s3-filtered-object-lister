import { isAbsentHead, isForbiddenHead, isListBadRequest } from '../src/core/s3-error';

describe('absent head', () => {
  test.each([
    { label: 'status 404', error: { $metadata: { httpStatusCode: 404 } }, expected: true },
    { label: 'status 403', error: { $metadata: { httpStatusCode: 403 } }, expected: false },
    { label: 'status 500', error: { name: 'NotFound', $metadata: { httpStatusCode: 500 } }, expected: false },
    { label: 'NotFound name', error: { name: 'NotFound' }, expected: true },
    { label: 'NoSuchKey name', error: { name: 'NoSuchKey' }, expected: true },
    { label: 'Forbidden name', error: { name: 'Forbidden' }, expected: false },
    { label: 'AccessDenied name', error: { name: 'AccessDenied' }, expected: false },
    { label: 'other name', error: { name: 'InternalError' }, expected: false },
    { label: 'numeric name', error: { name: 404 }, expected: false },
    { label: 'null metadata', error: { $metadata: null }, expected: false },
    { label: 'status string', error: { $metadata: { httpStatusCode: '404' } }, expected: false },
    { label: 'null', error: null, expected: false },
    { label: 'string', error: 'missing', expected: false },
  ])('$label is absent=$expected', ({ error, expected }) => {
    expect(isAbsentHead(error)).toBe(expected);
  });
});

describe('forbidden head', () => {
  test.each([
    { label: 'status 403', error: { $metadata: { httpStatusCode: 403 } }, expected: true },
    { label: 'status 404', error: { $metadata: { httpStatusCode: 404 } }, expected: false },
    { label: 'status 500', error: { name: 'Forbidden', $metadata: { httpStatusCode: 500 } }, expected: false },
    { label: 'Forbidden name', error: { name: 'Forbidden' }, expected: true },
    { label: 'AccessDenied name', error: { name: 'AccessDenied' }, expected: true },
    { label: 'NotFound name', error: { name: 'NotFound' }, expected: false },
    { label: 'other name', error: { name: 'InternalError' }, expected: false },
    { label: 'numeric name', error: { name: 403 }, expected: false },
    { label: 'null metadata', error: { $metadata: null }, expected: false },
    { label: 'status string', error: { $metadata: { httpStatusCode: '403' } }, expected: false },
    { label: 'null', error: null, expected: false },
    { label: 'string', error: 'forbidden', expected: false },
  ])('$label is forbidden=$expected', ({ error, expected }) => {
    expect(isForbiddenHead(error)).toBe(expected);
  });
});

describe('list bad request', () => {
  test.each([
    { label: 'status 400', error: { $metadata: { httpStatusCode: 400 } }, expected: true },
    { label: 'status 500', error: { $metadata: { httpStatusCode: 500 } }, expected: false },
    { label: 'no status', error: new Error('down'), expected: false },
  ])('$label is bad request=$expected', ({ error, expected }) => {
    expect(isListBadRequest(error)).toBe(expected);
  });
});
