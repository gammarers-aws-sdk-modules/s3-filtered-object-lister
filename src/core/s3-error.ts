const S3_HTTP_STATUS = Object.freeze({
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
} as const);

const HEAD_MISS_ERROR_NAME = Object.freeze({
  NOT_FOUND: 'NotFound',
  NO_SUCH_KEY: 'NoSuchKey',
  FORBIDDEN: 'Forbidden',
  ACCESS_DENIED: 'AccessDenied',
} as const);

const HEAD_MISS_ERROR_NAMES: readonly string[] = Object.values(HEAD_MISS_ERROR_NAME);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * HTTP status from an SDK error, when the client attached one.
 */
const httpStatusCode = (error: unknown): number | undefined => {
  if (!isRecord(error) || !isRecord(error.$metadata)) {
    return undefined;
  }
  const status = error.$metadata.httpStatusCode;
  if (typeof status !== 'number') {
    return undefined;
  }
  return status;
};

const errorName = (error: unknown): string | undefined => {
  if (!isRecord(error) || typeof error.name !== 'string') {
    return undefined;
  }
  return error.name;
};

const isHeadMissName = (name: string | undefined): boolean =>
  name !== undefined && HEAD_MISS_ERROR_NAMES.includes(name);

/**
 * HeadObject 404, or 403 when `s3:ListBucket` is missing and the key does not exist.
 * A known status other than those two is a real failure. Names are used only when the status is absent.
 */
export const isAbsentHead = (error: unknown): boolean => {
  const status = httpStatusCode(error);
  if (status === S3_HTTP_STATUS.NOT_FOUND || status === S3_HTTP_STATUS.FORBIDDEN) {
    return true;
  }
  if (status !== undefined) {
    return false;
  }
  return isHeadMissName(errorName(error));
};

/**
 * ListObjectsV2 rejected the request. Callers can separate this from throttling and server errors.
 */
export const isListBadRequest = (error: unknown): boolean =>
  httpStatusCode(error) === S3_HTTP_STATUS.BAD_REQUEST;
