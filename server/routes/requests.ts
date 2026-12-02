import type { Express } from 'express';
import type { Pool } from 'pg';
import { observe } from '../observability';
import { consumeLimit, sendRateLimit } from '../rate-limit';
import { findServiceAddressCandidates, UnresolvedAddressError, type AddressCandidate } from '../providers/geocode-address';
import { readServiceAddress, validateServiceRequest, type ServiceRequestInput, type ValidServiceRequest } from '../requests/validation';
import { resolveServiceLocation, locationToleranceMetres } from '../requests/location';
import { createLocationProofs } from '../requests/location-proof';

export function registerRequestRoutes(app: Express, pool: Pool) {
  const proofs=createLocationProofs();
  app.post('/api/service-location', async (request, response) => {
    if (!request.session.userId) return response.status(401).json({ error: 'Sign in to check an address.' });
    let address: string;
    try { address = readServiceAddress({...request.body,addressDoor:typeof request.body?.addressDoor==='string'?request.body.addressDoor.trim()||undefined:request.body?.addressDoor}); }
    catch (error) { return response.status(400).json({ error: (error as Error).message }); }
    const retryAfter = await consumeLimit(pool, 'service-address-user', request.session.userId, 30, 3600);
    if (retryAfter) return sendRateLimit(response, retryAfter);
    try {
      let candidates:AddressCandidate[];
      let savedPin:{latitude:number;longitude:number}|null=null;
      let savedChoice:string|null=null;
      const saved = request.body?.refresh === true ? null : (await pool.query<{
        id:string;latitude:number;longitude:number;address_latitude:number;address_longitude:number;preferred_language:string;location_source:string;
      }>(`SELECT id,latitude,longitude,address_latitude,address_longitude,preferred_language,location_source
        FROM service_requests WHERE user_id=$1 AND service_address=$2 AND location_source IS NOT NULL
          AND latitude IS NOT NULL AND longitude IS NOT NULL AND address_latitude IS NOT NULL
          AND created_at > clock_timestamp()-interval '30 days'
        ORDER BY created_at DESC,id DESC LIMIT 1`,[request.session.userId,address])).rows[0];
      if(saved){
        candidates=[{id:'saved-'+saved.id,name:'Your confirmed service address',formattedAddress:address,
          latitude:saved.address_latitude,longitude:saved.address_longitude,state:null,preferredLanguage:saved.preferred_language}];
        savedPin={latitude:saved.latitude,longitude:saved.longitude};savedChoice=saved.location_source;
      } else candidates=await findServiceAddressCandidates(address);
      const issued=proofs.issue(request.session.userId,address,candidates);
      response.json({...issued,candidates,savedPin,savedChoice,reused:!!saved});
    } catch (error) {
      response.status(error instanceof UnresolvedAddressError ? 422 : 503).json({
        error: error instanceof UnresolvedAddressError ? error.message : 'We could not verify the address right now. Please try again.',
        errorCode:error instanceof UnresolvedAddressError?'address_unresolved':'address_lookup_unavailable',
      });
    }
  });
  app.post('/api/service-requests', async (request, response) => {
    if (!request.session.userId) {
      response.status(401).json({ error: 'Sign in to save a request.' });
      return;
    }

    const userId = request.session.userId;
    const submissionId = request.get('Idempotency-Key') ?? null;
    if (submissionId !== null && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(submissionId)) {
      response.status(400).json({ error: 'Invalid submission ID.' });
      return;
    }
    if (submissionId !== null) {
      const { rows: [existing] } = await pool.query<{ id: string; created_at: Date }>(
        'SELECT id, created_at FROM service_requests WHERE user_id = $1 AND submission_id = $2',
        [userId, submissionId],
      );
      if (existing) {
        response.status(200).json({ requestId: Number(existing.id), createdAt: existing.created_at });
        return;
      }
    }
    let input: ValidServiceRequest;
    const requestStartedAt = new Date();
    let validationEndedAt: Date;
    let verifiedLocation: AddressCandidate;

    try {
      input = await observe(
        'Validate service request',
        {},
        async () => validateServiceRequest((request.body ?? {}) as ServiceRequestInput),
      );
    } catch (error) {
      response.status(400).json({ error: error instanceof Error ? error.message : 'Invalid request.' });
      return;
    }

    try {
      if(request.body?.locationConfirmed!==true)throw Error('Confirm your service location before submitting.');
      const checked=proofs.verify(request.body.locationProof,userId,input.serviceAddress);
      const selected=checked.candidates.find(candidate=>candidate.id===request.body.selectedCandidateId);
      if(!selected)throw Error('Choose one of the address matches before submitting.');
      verifiedLocation=selected;
    } catch (error) {
      response.status(409).json({ error:error instanceof Error?error.message:'Check your service location again.',errorCode:'location_confirmation_required' });
      return;
    }
    const location = resolveServiceLocation(verifiedLocation, input.pinLocation, input.locationChoice);
    if (location.needsChoice) {
      response.status(409).json({ errorCode: 'location_mismatch',
        error: 'Your address and selected pin are more than 500 metres apart. Which location should we use?',
        distanceMetres: location.distanceMetres, thresholdMetres: locationToleranceMetres,
        addressLocation: location.address, pinLocation: location.pin });
      return;
    }
    validationEndedAt = new Date();

    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      const requestResult = await observe(
        'Save service request',
        {
          serviceType: input.serviceType,
          bookingPermission: input.bookingPermission,
        },
        async () => client.query<{ id: string; created_at: Date }>(
          `INSERT INTO service_requests (
             user_id, service_type, custom_service, description,
             contact_name, contact_phone, service_address,
             preferred_date, preferred_time_window, agent_call_time_window,
             max_visit_fee, share_name, share_phone, share_address,
             booking_permission, submission_id, collect_offers, latitude, longitude
           )
           VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
             $11, $12, $13, $14, $15, $16, true, $17, $18
           )
           ON CONFLICT (user_id, submission_id) DO NOTHING
           RETURNING id, created_at`,
          [
            userId,
            input.serviceType,
            input.customService,
            input.description,
            input.contactName,
            input.contactPhone,
            input.serviceAddress,
            input.preferredDate,
            input.preferredTimeWindow,
            input.agentCallTimeWindow,
            input.maxVisitFee,
            input.shareName,
            input.sharePhone,
            input.shareAddress,
            input.bookingPermission,
            submissionId,
            null,
            null,
          ],
        ),
      );

      const saved = requestResult.rows[0];
      if (!saved) {
        const { rows: [existing] } = await client.query<{ id: string; created_at: Date }>(
          'SELECT id, created_at FROM service_requests WHERE user_id = $1 AND submission_id = $2',
          [userId, submissionId],
        );
        await client.query('COMMIT');
        response.status(200).json({ requestId: Number(existing.id), createdAt: existing.created_at });
        return;
      }

      const retryAfter = await consumeLimit(client, 'service-request-user', userId, 20, 3600);
      if (retryAfter) {
        await client.query('ROLLBACK');
        sendRateLimit(response, retryAfter);
        return;
      }
      const requestId = saved.id;

      await client.query(
        `INSERT INTO scheduled_jobs (request_id, run_at, message)
         VALUES ($1, CURRENT_TIMESTAMP, 'Search for service providers')`,
        [requestId],
      );

      await client.query(`UPDATE service_requests SET latitude = $2, longitude = $3, preferred_language = $4,
        address_latitude = $5, address_longitude = $6, pin_latitude = $7, pin_longitude = $8,
        location_source = $9, location_distance_metres = $10 WHERE id = $1`,
        [requestId, location.coordinates.latitude, location.coordinates.longitude, verifiedLocation.preferredLanguage,
          verifiedLocation.latitude, verifiedLocation.longitude, input.pinLocation.latitude,
          input.pinLocation.longitude, location.source, location.distanceMetres]);
      const savedAt = new Date();

      await client.query(
        `INSERT INTO request_events (
           request_id, event_type, status, actor, started_at, ended_at,
           duration_ms, message, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          requestId,
          'request_received',
          'completed',
          'system',
          requestStartedAt,
          validationEndedAt,
          validationEndedAt.getTime() - requestStartedAt.getTime(),
          'Request validated and accepted.',
          { serviceType: input.serviceType, locationConfirmed:true, selectedCandidateId:request.body.selectedCandidateId,
            confirmedAddress:verifiedLocation.formattedAddress,confirmedLocationName:verifiedLocation.name },
        ],
      );

      await client.query(
        `INSERT INTO request_events (
           request_id, event_type, status, actor, started_at, ended_at,
           duration_ms, message, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          requestId,
          'request_saved',
          'completed',
          'system',
          validationEndedAt,
          savedAt,
          savedAt.getTime() - validationEndedAt.getTime(),
          'Request saved to PostgreSQL.',
          { bookingPermission: input.bookingPermission },
        ],
      );

      if (input.rememberDetails) {
        await client.query(
          `UPDATE users
           SET contact_name = $1, contact_phone = $2, service_address = $3
           WHERE id = $4`,
          [input.contactName, input.contactPhone, input.serviceAddress, request.session.userId],
        );
      }

      await client.query('COMMIT');
      response.status(201).json({
        requestId: Number(requestId),
        createdAt: saved.created_at,
      });
    } catch {
      await client.query('ROLLBACK');
      console.error('service_request_save_failed');
      response.status(500).json({ error: 'Could not save your request. Please try again.' });
    } finally {
      client.release();
    }
  });
}
