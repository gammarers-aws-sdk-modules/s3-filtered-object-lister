const S3_HTTP_STATUS = Object.freeze({
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
} as const);

const HEAD_MISSING_ERROR_NAME = Object.freeze({
  NOT_FOUND: 'NotFound',
  NO_SUCH_KEY: 'NoSuchKey',
} as const);

const HEAD_FORBIDDEN_ERROR_NAME = Object.freeze({
  FORBIDDEN: 'Forbidden',
  ACCESS_DENIED: 'AccessDenied',
} as const);

const HEAD_MISSING_ERROR_NAMES: readonly string[] = Object.values(HEAD_MISSING_ERROR_NAME);

const HEAD_FORBIDDEN_ERROR_NAMES: readonly string[] = Object.values(HEAD_FORBIDDEN_ERROR_NAME);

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

const isNamed = (name: string | undefined, names: readonly string[]): boolean =>
  name !== undefined && names.includes(name);

/**
 * A known status other than `status` is a real failure. Names are used only when the status is absent.
 */
const matchesHeadStatus = (error: unknown, status: number, names: readonly string[]): boolean => {
  const code = httpStatusCode(error);
  if (code === status) {
    return true;
  }
  if (code !== undefined) {
    return false;
  }
  return isNamed(errorName(error), names);
};

/**
 * HeadObject 404. A known status other than 404 is a real failure. Names are used only when the status is absent.
 */
export const isAbsentHead = (error: unknown): boolean =>
  matchesHeadStatus(error, S3_HTTP_STATUS.NOT_FOUND, HEAD_MISSING_ERROR_NAMES);

/**
 * HeadObject 403. A known status other than 403 is a real failure. Names are used only when the status is absent.
 */
export const isForbiddenHead = (error: unknown): boolean =>
  matchesHeadStatus(error, S3_HTTP_STATUS.FORBIDDEN, HEAD_FORBIDDEN_ERROR_NAMES);

/**
 * ListObjectsV2 rejected the request. Callers can separate this from throttling and server errors.
 */
export const isListBadRequest = (error: unknown): boolean =>
  httpStatusCode(error) === S3_HTTP_STATUS.BAD_REQUEST;
