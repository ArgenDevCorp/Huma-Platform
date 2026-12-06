/**
 * B15 limits (decision 13). The P0 measurements at the limit were not run yet
 * (docs/B15-DESIGN.md §5): until then these are the plan's values.
 */
export const MAX_SINGLE_PDF_BYTES = 150 * 1024 * 1024;
export const MAX_SINGLE_PDF_PAGES = 3000;
export const MAX_ZIP_BYTES = 300 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 2000;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 600 * 1024 * 1024;
/** Same as the B3 upload limit (`MAX_FILE_BYTES`). */
export const MAX_ITEM_BYTES = 10 * 1024 * 1024;
export const MAX_ITEM_PAGES = 10;
export const MAX_BATCH_ITEMS = 2000;
/** Items per `matchPayslipItemsFn` call (decision 19). */
export const MATCH_CHUNK = 200;
/** Parallel uploads from the browser (decision 25). */
export const UPLOAD_CONCURRENCY = 3;
/** Fallback CUIL decryptions per match call (decision 15). */
export const MATCH_FALLBACK_MAX = 3000;
/** The upload wizard is desktop only (decision 57). */
export const WIZARD_MIN_WIDTH = 1024;
