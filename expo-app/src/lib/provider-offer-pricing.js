export const PROVIDER_OFFER_MIN_IQD = 15000;
export const PROVIDER_OFFER_MAX_IQD = 500000;
export const PROVIDER_OFFER_STEP_IQD = 5000;

function toWesternDigits(value) {
  return String(value ?? "")
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[^0-9]/g, "");
}

export function getProviderOfferFloor(customerBudget) {
  const budget = Number(customerBudget);
  const safeBudget = Number.isFinite(budget) && budget > 0 ? budget : 0;
  return Math.max(
    PROVIDER_OFFER_MIN_IQD,
    Math.ceil(safeBudget / PROVIDER_OFFER_STEP_IQD) * PROVIDER_OFFER_STEP_IQD,
  );
}

export function normalizeProviderOfferAmount(value, customerBudget) {
  const digits = toWesternDigits(value);
  if (!digits) return null;
  const amount = Number(digits);
  const floor = getProviderOfferFloor(customerBudget);
  if (
    !Number.isSafeInteger(amount) ||
    amount < floor ||
    amount > PROVIDER_OFFER_MAX_IQD ||
    amount % PROVIDER_OFFER_STEP_IQD !== 0
  ) {
    return null;
  }
  return amount;
}

export function stepProviderOfferAmount(currentValue, direction, customerBudget) {
  const floor = getProviderOfferFloor(customerBudget);
  const current = normalizeProviderOfferAmount(currentValue, customerBudget) ?? floor;
  const next = current + Math.sign(direction) * PROVIDER_OFFER_STEP_IQD;
  return Math.min(PROVIDER_OFFER_MAX_IQD, Math.max(floor, next));
}
