/**
 * Base error for failures raised by this package.
 */
export abstract class S3FilteredObjectListerError extends Error {
  override readonly name: string = 'S3FilteredObjectListerError';

  protected constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, S3FilteredObjectListerError.prototype);
  }
}

/**
 * `list` rejected the caller's input.
 */
export class S3FilteredObjectListerValidateError extends S3FilteredObjectListerError {
  override readonly name: string = 'S3FilteredObjectListerValidateError';

  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, S3FilteredObjectListerValidateError.prototype);
  }
}

/**
 * `ListObjectsV2` failed with HTTP 400, including an invalid `StartAfter`.
 */
export class S3FilteredObjectListerInvalidStartAfterError extends S3FilteredObjectListerError {
  override readonly name: string = 'S3FilteredObjectListerInvalidStartAfterError';
  /**
   * The SDK error from `ListObjectsV2`.
   */
  readonly cause: unknown;

  constructor(cause: unknown) {
    super('ListObjectsV2 failed with status 400');
    this.cause = cause;
    Object.setPrototypeOf(this, S3FilteredObjectListerInvalidStartAfterError.prototype);
  }
}
