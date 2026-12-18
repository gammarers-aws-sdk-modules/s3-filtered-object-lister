/**
 * Counts that decide whether `list` has filled `maxResults` or `maxScanned`.
 */
export interface ListProgress {
  readonly scanned: number;
  readonly maxScanned: number;
  readonly resultCount: number;
  readonly maxResults: number;
}

/**
 * The call has kept enough objects, or it has read enough keys, to stop.
 */
export const isListBudgetExhausted = (progress: ListProgress): boolean =>
  progress.scanned >= progress.maxScanned || progress.resultCount >= progress.maxResults;

/**
 * Where this call stopped on the current page.
 */
export interface PageResume {
  readonly lastKey: string | undefined;
  /**
   * A later key on this page was not counted.
   */
  readonly stoppedBeforePageEnd: boolean;
  readonly pageTruncated: boolean;
}

/**
 * Resume key for the next `startAfter`.
 * `ContinuationToken` cannot restart mid-page, so the key is the last one counted.
 * Absent when this page was read to the end and S3 has no further page.
 */
export const nextStartAfterFor = (page: PageResume): string | undefined => {
  if (page.lastKey === undefined) {
    return undefined;
  }
  if (page.stoppedBeforePageEnd || page.pageTruncated) {
    return page.lastKey;
  }
  return undefined;
};

/**
 * Whether S3 reported another page and returned a token for it.
 */
export interface NextPage {
  readonly pageTruncated: boolean;
  readonly hasContinuationToken: boolean;
}

/**
 * Another `ListObjectsV2` page should be read in this call.
 */
export const shouldReadNextPage = (page: NextPage): boolean =>
  page.pageTruncated && page.hasContinuationToken;
