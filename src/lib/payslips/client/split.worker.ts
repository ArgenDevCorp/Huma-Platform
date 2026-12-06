/// <reference lib="webworker" />
/** Web Worker that splits the single PDF off the main thread (decision 9). */
import { splitPdf, type PageRange } from "./split";
import { PayslipClientError } from "./types";

type SplitRequest = { id: number; bytes: ArrayBuffer; ranges: PageRange[] };

self.onmessage = async (event: MessageEvent<SplitRequest>) => {
  const { id, bytes, ranges } = event.data;
  try {
    const blobs = await splitPdf(bytes, ranges);
    self.postMessage({ id, blobs });
  } catch (error) {
    const code = error instanceof PayslipClientError ? error.code : "unreadable";
    self.postMessage({ id, error: code });
  }
};
