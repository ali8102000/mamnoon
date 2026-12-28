-- Avoid per-row auth.uid() evaluation in participant-read policies.
-- This preserves the exact access rules while allowing Postgres to evaluate
-- the current user once as an initplan for each query.

DROP POLICY IF EXISTS provider_no_show_reports_participant_read
  ON public.provider_no_show_reports;

CREATE POLICY provider_no_show_reports_participant_read
  ON public.provider_no_show_reports
  FOR SELECT
  TO authenticated
  USING (
    provider_id = (SELECT auth.uid())
    OR (SELECT public.has_admin_access((SELECT auth.uid())))
    OR EXISTS (
      SELECT 1
      FROM public.service_requests r
      WHERE r.id = provider_no_show_reports.request_id
        AND r.customer_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Trip parties read proposals"
  ON public.trip_change_proposals;

CREATE POLICY "Trip parties read proposals"
  ON public.trip_change_proposals
  FOR SELECT
  TO authenticated
  USING (
    requested_by = (SELECT auth.uid())
    OR target_user = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.service_requests sr
      WHERE sr.id = trip_change_proposals.request_id
        AND (
          sr.customer_id = (SELECT auth.uid())
          OR sr.provider_id = (SELECT auth.uid())
        )
    )
  );
