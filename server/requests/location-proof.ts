import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {coordinates} from '../providers/coordinates.js';
import {addressSearchInput,type AddressCandidate} from '../providers/geocode-address.js';

const candidateSchema=coordinates.extend({id:z.string().min(1).max(250),name:z.string().max(500),
  formattedAddress:z.string().max(2000),state:z.string().nullable(),preferredLanguage:z.string().max(20)});
const proofSchema=z.object({userId:z.string(),addressHash:z.string(),expiresAt:z.number(),candidates:z.array(candidateSchema).min(1).max(5)});
export const locationProofLifetimeMs=15*60_000;
export const locationAddressKey=(address:string)=>createHash('sha256').update(addressSearchInput(address).query).digest('hex');

export function createLocationProofs(secret=process.env.SESSION_SECRET||randomBytes(32).toString('hex')) {
  const sign=(value:string)=>createHmac('sha256',secret).update('location-proof:v1:'+value).digest('base64url');
  return {
    issue(userId:string,address:string,candidates:AddressCandidate[],now=Date.now()) {
      const expiresAt=now+locationProofLifetimeMs;
      const body=Buffer.from(JSON.stringify(proofSchema.parse({userId,addressHash:locationAddressKey(address),expiresAt,candidates}))).toString('base64url');
      return {proof:body+'.'+sign(body),expiresAt};
    },
    verify(token:unknown,userId:string,address:string,now=Date.now()) {
      if(typeof token!=='string'||token.length>30000)throw Error('Check and confirm your service location again.');
      const [body,signature,...extra]=token.split('.');
      if(!body||!signature||extra.length||!/^[A-Za-z0-9_-]{43}$/.test(signature))throw Error('Check and confirm your service location again.');
      const expected=Buffer.from(sign(body));const received=Buffer.from(signature);
      if(expected.length!==received.length||!timingSafeEqual(expected,received))throw Error('Check and confirm your service location again.');
      const value=proofSchema.parse(JSON.parse(Buffer.from(body,'base64url').toString('utf8')));
      if(value.userId!==userId||value.addressHash!==locationAddressKey(address)||value.expiresAt<=now)throw Error('Your location check expired or the address changed. Check it again.');
      return value;
    },
  };
}
