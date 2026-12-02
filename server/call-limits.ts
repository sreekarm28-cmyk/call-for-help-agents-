export const maxAccountVendors = 10;
export const maxInitialProvidersPerRequest = 3;

// Queries alias the service request as r. Repeat calls to a contacted provider
// remain allowed; confirmation calls are checked separately by their own policy.
export function canContactRequestProvider(placeIdSql: string) {
  return `((SELECT count(DISTINCT contacted.google_place_id) FROM call_attempts contacted
    WHERE contacted.request_id = r.id AND contacted.confirmation_booking_id IS NULL
      AND (contacted.started_at IS NOT NULL OR contacted.transcript IS NOT NULL)) < ${maxInitialProvidersPerRequest}
    OR EXISTS (SELECT 1 FROM call_attempts contacted WHERE contacted.request_id = r.id
      AND contacted.confirmation_booking_id IS NULL AND contacted.google_place_id = ${placeIdSql}
      AND (contacted.started_at IS NOT NULL OR contacted.transcript IS NOT NULL)))`;
}

// Queries using this fragment alias the current service request as r.
export const accountVendorCount = `(SELECT count(DISTINCT previous.google_place_id) FROM call_attempts previous
  JOIN service_requests previous_request ON previous_request.id = previous.request_id
  WHERE previous_request.user_id = r.user_id
    AND (previous.started_at IS NOT NULL OR previous.transcript IS NOT NULL))`;

// The provider is identified by its Google place ID, not the overridden test phone.
// placeIdSql is an internal SQL column expression, never user input.
export function canCallProvider(placeIdSql: string) {
  return `(${accountVendorCount} < ${maxAccountVendors} OR EXISTS (
    SELECT 1 FROM call_attempts previous
    JOIN service_requests previous_request ON previous_request.id = previous.request_id
    WHERE previous_request.user_id = r.user_id
      AND previous.google_place_id = ${placeIdSql}
      AND (previous.started_at IS NOT NULL OR previous.transcript IS NOT NULL)
  ))`;
}
