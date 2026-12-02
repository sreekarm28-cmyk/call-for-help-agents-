type GoogleDiagnostic = { service?: string; httpStatus?: number; reason?: string; networkCode?: string };
export class GoogleRequestError extends Error {
  constructor(message: string, readonly diagnostic: GoogleDiagnostic = {}, options?: ErrorOptions) { super(message, options); }
}
export class TemporaryGoogleError extends GoogleRequestError {}

const safeReasons = new Set(['API_KEY_INVALID','API_KEY_SERVICE_BLOCKED','API_KEY_IP_ADDRESS_BLOCKED',
  'API_KEY_HTTP_REFERRER_BLOCKED','SERVICE_DISABLED','BILLING_DISABLED','CONSUMER_INVALID',
  'ACCESS_TOKEN_SCOPE_INSUFFICIENT','RATE_LIMIT_EXCEEDED','QUOTA_EXCEEDED','DAILY_LIMIT_EXCEEDED',
  'REQUEST_DENIED','OVER_DAILY_LIMIT','OVER_QUERY_LIMIT','UNKNOWN_ERROR','INVALID_REQUEST',
  'PERMISSION_DENIED','UNAUTHENTICATED','RESOURCE_EXHAUSTED','UNAVAILABLE','INTERNAL']);

export function googleFailureDetails(error: unknown): GoogleDiagnostic {
  if (error instanceof GoogleRequestError) return error.diagnostic;
  if (error instanceof Error && error.message === 'A Google Places API key is required.') return {reason:'API_KEY_MISSING'};
  if (error instanceof Error && error.name === 'ZodError') return {reason:'INVALID_GOOGLE_RESPONSE'};
  if (error instanceof SyntaxError) return {reason:'INVALID_JSON_RESPONSE'};
  return {reason:'UNEXPECTED_LOOKUP_ERROR'};
}

export async function fetchGoogle(service: string, url: string | URL, options: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    const value=error as {name?:string;cause?:{code?:string}};
    const code=value.cause?.code ?? value.name;
    const networkCode=code && ['ENOTFOUND','ECONNRESET','ETIMEDOUT','ECONNREFUSED','TimeoutError','AbortError'].includes(code) ? code : 'NETWORK_ERROR';
    throw new TemporaryGoogleError(`${service} could not be reached.`, {service,reason:'NETWORK_ERROR',networkCode}, {cause:error});
  }
  if (response.ok) return response;

  const message = `${service} returned HTTP ${response.status}.`;
  let reason: string | undefined;
  try {
    const body=await response.json() as {error?:{status?:string;details?:Array<{reason?:string}>}};
    reason=body.error?.details?.map(detail=>detail.reason).find(value=>value!==undefined&&safeReasons.has(value));
    if (!reason && body.error?.status && safeReasons.has(body.error.status)) reason=body.error.status;
  } catch { /* Do not log provider bodies, URLs, keys, or arbitrary error messages. */ }
  const diagnostic={service,httpStatus:response.status,reason:reason??'HTTP_ERROR'};
  if ([408, 429].includes(response.status) || response.status >= 500) {
    throw new TemporaryGoogleError(message,diagnostic);
  }
  throw new GoogleRequestError(message,diagnostic);
}
