export declare const PROVIDER_OFFER_MIN_IQD: 15000;
export declare const PROVIDER_OFFER_MAX_IQD: 500000;
export declare const PROVIDER_OFFER_STEP_IQD: 5000;

export declare function getProviderOfferFloor(customerBudget: number | string | null | undefined): number;
export declare function normalizeProviderOfferAmount(value: number | string | null | undefined, customerBudget: number | string | null | undefined): number | null;
export declare function stepProviderOfferAmount(currentValue: number | string | null | undefined, direction: number, customerBudget: number | string | null | undefined): number;
