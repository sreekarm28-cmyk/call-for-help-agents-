import { z } from 'zod';
import { coordinates } from './coordinates.js';
import { fetchGoogle, TemporaryGoogleError, GoogleRequestError } from './google-request.js';
import { languageForState } from './state-language.js';
import type { Coordinates } from './coordinates.js';

export type VerifiedServiceAddress = Coordinates & { state: string | null; preferredLanguage: string };

function verifiedAddress(location: Coordinates, state: string | null): VerifiedServiceAddress {
  return { ...location, state, preferredLanguage: languageForState(state) };
}

export class UnresolvedAddressError extends Error {
  constructor() {
    super('We could not locate the service address. Check the street, city, and postal code.');
  }
}

const geocodingResponse = z.object({
  status: z.string(),
  results: z.array(z.object({
    partial_match: z.boolean().optional(),
    address_components: z.array(z.object({ long_name: z.string(), types: z.array(z.string()) })).optional(),
    geometry: z.object({ location: z.object({ lat: z.number(), lng: z.number() }) }),
  })).optional(),
});

const placeAddressResponse = z.object({
  places: z.array(z.object({
    id: z.string().optional(),
    displayName: z.object({ text: z.string() }).optional(),
    formattedAddress: z.string().optional(),
    types: z.array(z.string()).optional(),
    location: coordinates.optional(),
    // Google can omit empty repeated fields in Places JSON responses.
    addressComponents: z.array(z.object({ longText: z.string(), types: z.array(z.string()).default([]) })).optional(),
  })).optional(),
  nextPageToken: z.string().optional(),
});
const precisePlaceTypes = new Set(['street_address', 'premise', 'subpremise', 'point_of_interest', 'establishment']);

const normalizedBuildingName = (value: string) => value.normalize('NFKC').toLocaleLowerCase('en-IN').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function searchAddressPlaces(address: string, limit = 2) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) throw new Error('A Google Places API key is required.');

  const response = await fetchGoogle('Google Places address lookup', 'https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.formattedAddress,places.types,places.addressComponents,nextPageToken',
    },
    body: JSON.stringify({ textQuery: address, pageSize: limit, regionCode: 'IN', languageCode: 'en' }),
  });

  return placeAddressResponse.parse(await response.json());
}

type AddressPlace = NonNullable<z.infer<typeof placeAddressResponse>['places']>[number];
function acceptablePlace(place: AddressPlace, postalCode: string | undefined) {
  const postalCodeMatches = !!postalCode && !!place.formattedAddress?.match(/\b[1-9]\d{5}\b/g)?.includes(postalCode);
  return !!place.location && !!(place.types?.some(type => precisePlaceTypes.has(type))
    || (postalCodeMatches && place.types?.includes('route'))) && (!postalCode || postalCodeMatches);
}

async function resolveWithPlaces(address: string, postalCode: string | undefined, buildingName?: string) {
  const data = await searchAddressPlaces(address);
  const candidates = data.places ?? [];
  // A named building can resolve an otherwise ambiguous search. Never just choose
  // the first result, or use an evaluation reference pin to influence selection.
  const matches = candidates.length === 1 ? candidates : buildingName?.trim()
    ? candidates.filter(candidate => candidate.displayName?.text
      && normalizedBuildingName(candidate.displayName.text) === normalizedBuildingName(buildingName)) : [];
  const [place] = matches;
  if (matches.length !== 1 || data.nextPageToken || !place?.location
      || !acceptablePlace(place, postalCode)) {
    throw new UnresolvedAddressError();
  }
  const state = place.addressComponents?.find((part) => part.types.includes('administrative_area_level_1'))?.longText ?? null;
  return verifiedAddress(place.location, state);
}

export function addressSearchInput(address: string) {
  const lines=address.split('\n');
  if (lines.length===5 && /^[1-9]\d{5}$/.test(lines[4])) return {
    query:`${lines[1]}, ${lines[2]}, ${lines[3]} ${lines[4]}, India`,postalCode:lines[4],
  };
  if (lines.length===4 && /^[1-9]\d{5}$/.test(lines[3])) return {
    query:`${lines[1]}, ${lines[2]} ${lines[3]}, India`,postalCode:lines[3],
  };
  if (lines.length===3 && /^[1-9]\d{5}$/.test(lines[2])) return {
    query:`${lines[0]}, ${lines[1]} ${lines[2]}, India`,postalCode:lines[2],
  };
  return {query:address,postalCode:address.match(/\b[1-9]\d{5}\b/)?.[0]};
}

export type AddressCandidate = VerifiedServiceAddress & {id:string;name:string;formattedAddress:string};
export async function findServiceAddressCandidates(address: string): Promise<AddressCandidate[]> {
  // Use the configured Geocoding path when supplied. Its strict verifier can
  // safely return one match; ambiguous results remain unresolved on that path.
  if (process.env.GOOGLE_GEOCODING_API_KEY?.trim()) {
    const location=await verifyServiceAddress(address);
    return [{...location,id:'geocoding-0',name:'Address match',formattedAddress:addressSearchInput(address).query}];
  }
  const input=addressSearchInput(address);
  const data=await searchAddressPlaces(input.query,5);
  const candidates=(data.places??[]).filter(place=>acceptablePlace(place,input.postalCode)).map((place,index)=>({
    ...verifiedAddress(place.location!,place.addressComponents?.find(part=>part.types.includes('administrative_area_level_1'))?.longText??null),
    id:place.id??'candidate-'+index,name:place.displayName?.text??'Address match '+(index+1),
    formattedAddress:place.formattedAddress??input.query,
  }));
  const unique=[...new Map(candidates.map(candidate=>[candidate.id,candidate])).values()];
  if(!unique.length)throw new UnresolvedAddressError();
  return unique;
}

async function resolveAddress(query: string, postalCode: string | undefined, buildingName?: string) {
  const apiKey = process.env.GOOGLE_GEOCODING_API_KEY?.trim();
  if (!apiKey) return resolveWithPlaces(query, postalCode, buildingName);

  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search = new URLSearchParams({ address: query, region: 'in', language: 'en', key: apiKey }).toString();
  const response = await fetchGoogle('Google Geocoding', url, {});

  const data = geocodingResponse.parse(await response.json());
  if (data.status === 'ZERO_RESULTS') throw new UnresolvedAddressError();
  if (data.status === 'UNKNOWN_ERROR' || data.status === 'OVER_QUERY_LIMIT') {
    throw new TemporaryGoogleError(`Google Geocoding returned ${data.status}.`, {service:'Google Geocoding',httpStatus:200,reason:data.status});
  }
  if (data.status !== 'OK') throw new GoogleRequestError('Google Geocoding rejected the request.', {
    service:'Google Geocoding',httpStatus:200,
    reason:['REQUEST_DENIED','OVER_DAILY_LIMIT','INVALID_REQUEST'].includes(data.status)?data.status:'GEOCODING_ERROR',
  });
  if (data.results?.length !== 1 || data.results[0].partial_match
      || (postalCode && !data.results[0].address_components?.some(
        (part) => part.types.includes('postal_code') && part.long_name === postalCode,
      ))) {
    throw new UnresolvedAddressError();
  }
  const { lat, lng } = data.results[0].geometry.location;
  const state = data.results[0].address_components?.find((part) => part.types.includes('administrative_area_level_1'))?.long_name ?? null;
  return verifiedAddress(coordinates.parse({ latitude: lat, longitude: lng }), state);
}

export async function verifyServiceAddress(address: string) {
  const lines = address.split('\n');
  if (lines.length === 5 && /^[1-9]\d{5}$/.test(lines[4])) {
    const [, building, street, areaCity, pinCode] = lines;
    return resolveAddress(`${building}, ${street}, ${areaCity} ${pinCode}, India`, pinCode, building);
  }
  if (lines.length === 4 && /^[1-9]\d{5}$/.test(lines[3])) {
    const [, street, areaCity, pinCode] = lines;
    return resolveAddress(`${street}, ${areaCity} ${pinCode}, India`, pinCode);
  }
  const structuredPin = lines.length === 3 && /^[1-9]\d{5}$/.test(lines[2]) ? lines[2] : undefined;
  if (!structuredPin) return resolveAddress(address, address.match(/\b[1-9]\d{5}\b/)?.[0]);

  const [street, areaCity] = lines;
  const locality = `${areaCity} ${structuredPin}, India`;
  try {
    return await resolveAddress(`${street}, ${locality}`, structuredPin);
  } catch (error) {
    if (!(error instanceof UnresolvedAddressError)) throw error;
    // Preserve numbered roads (for example "5th Main") and strip only a leading house number.
    const streetOnly = street.replace(/^(?:(?:house|flat|door)\s+(?:no\.?\s*)?|no\.?\s*|#\s*)?\d+[a-z]?(?:[/-]\d+[a-z]?)*(?:\s*,\s*|\s+)/i, '').trim();
    if (!streetOnly || streetOnly === street || /^\d/.test(streetOnly) && !street.includes(',')) throw error;
    return resolveAddress(`${streetOnly}, ${locality}`, structuredPin);
  }
}

export async function geocodeServiceAddress(address: string): Promise<Coordinates> {
  const { latitude, longitude } = await verifyServiceAddress(address);
  return { latitude, longitude };
}
