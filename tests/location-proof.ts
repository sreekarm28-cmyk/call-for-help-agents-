import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createLocationProofs,locationProofLifetimeMs} from '../server/requests/location-proof.js';
const candidate={id:'google-1',name:'Test Building',formattedAddress:'Test Street, Bengaluru 560038',latitude:12.97,longitude:77.6,state:'Karnataka',preferredLanguage:'kn'};
const address='Flat 1\nTest Building\nTest Street\nBengaluru\n560038';
test('signed location choices reject edits, changed search address, other accounts and expired checks',()=>{
  const codec=createLocationProofs('test-secret'),now=Date.now();
  const issued=codec.issue('user-1',address,[candidate],now);
  assert.equal(codec.verify(issued.proof,'user-1',address,now).candidates[0].id,candidate.id);
  assert.equal(codec.verify(issued.proof,'user-1',address.replace('Flat 1','Flat 9'),now).candidates[0].id,candidate.id,'Door changes do not change Google lookup.');
  for(const token of ['bad',issued.proof.replace(/^./,issued.proof[0]==='a'?'b':'a')])assert.throws(()=>codec.verify(token,'user-1',address,now));
  assert.throws(()=>codec.verify(issued.proof,'user-2',address,now));
  assert.throws(()=>codec.verify(issued.proof,'user-1',address.replace('Test Street','Other Street'),now));
  assert.throws(()=>codec.verify(issued.proof,'user-1',address,now+locationProofLifetimeMs));
});
