export type TaxiRequestIdempotencyRecord = {
  key: string;
  fingerprint: string;
  reused: boolean;
};

export declare function createTaxiRequestIdempotencyKey(
  randomFill?: (bytes: Uint8Array) => void,
): string;

export declare function getTaxiRequestIdempotencyRecord(
  savedRecord: string | null,
  intent: unknown,
  createKey?: () => string,
): TaxiRequestIdempotencyRecord;

export declare function serializeTaxiRequestIdempotencyRecord(
  record: TaxiRequestIdempotencyRecord,
): string;
