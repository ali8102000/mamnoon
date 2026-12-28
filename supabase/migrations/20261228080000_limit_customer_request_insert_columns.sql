-- Restrict authenticated request creation to customer-controlled fields only.
-- Server-owned lifecycle, settlement, pricing and provider assignment columns
-- are populated by trusted RPCs and database triggers, not by client INSERTs.

REVOKE INSERT ON public.service_requests FROM authenticated, anon, PUBLIC;

GRANT INSERT (
  customer_id,
  coupon_code,
  type,
  vehicle_category,
  vehicle_type,
  governorate_key,
  pickup_text,
  pickup_lat,
  pickup_lng,
  dest_text,
  dest_lat,
  dest_lng,
  customer_price,
  pricing_mode,
  large_vehicle_urgency_enabled,
  service_urgency_enabled,
  notes,
  service_id,
  level_required,
  workers_count,
  work_hours,
  work_description
) ON public.service_requests TO authenticated;
