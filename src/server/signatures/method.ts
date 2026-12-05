/**
 * Provider seam (docs/B6-DESIGN.md §13). Only HUMA's own electronic signature exists; it is
 * recorded as `method` in the `signed` event. A future digital signature would be another
 * method with its own table. No empty interfaces or provider columns on purpose.
 */
export type SignatureMethod = "huma_electronic";

export const SIGNATURE_METHOD: SignatureMethod = "huma_electronic";
