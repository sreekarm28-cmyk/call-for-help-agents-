import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fetchGoogle,googleFailureDetails,TemporaryGoogleError} from '../server/providers/google-request.js';
import {verifyServiceAddress,findServiceAddressCandidates,UnresolvedAddressError} from '../server/providers/geocode-address.js';
import {validateServiceRequest} from '../server/requests/validation.js';
import {validateLocationCases} from '../server/evaluation/location.js';

test('Google failures report HTTP status and allowlisted reason without provider messages or keys',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({error:{status:'PERMISSION_DENIED',message:'secret-key private-address',details:[{reason:'API_KEY_SERVICE_BLOCKED'}]}},{status:403});
  try {await assert.rejects(()=>fetchGoogle('Google Places','https://example.test/?key=secret-key',{}),error=>{
    assert.deepEqual(googleFailureDetails(error),{service:'Google Places',httpStatus:403,reason:'API_KEY_SERVICE_BLOCKED'});
    assert.ok(!JSON.stringify(googleFailureDetails(error)).includes('secret-key'));return true;
  });} finally {globalThis.fetch=original;}
});
test('temporary Google errors remain retryable and network diagnostics omit raw messages',async()=>{
  const original=globalThis.fetch;
  try {
    globalThis.fetch=async()=>Response.json({error:{status:'RESOURCE_EXHAUSTED'}},{status:429});
    await assert.rejects(()=>fetchGoogle('Google Places','https://example.test',{}),error=>error instanceof TemporaryGoogleError&&googleFailureDetails(error).httpStatus===429);
    globalThis.fetch=async()=>{throw new Error('https://example.test/?key=secret-key');};
    await assert.rejects(()=>fetchGoogle('Google Places','https://example.test',{}),error=>{
      assert.deepEqual(googleFailureDetails(error),{service:'Google Places',reason:'NETWORK_ERROR',networkCode:'NETWORK_ERROR'});return true;
    });
  }finally{globalThis.fetch=original;}
});

test('Places address components may omit types without weakening ambiguity or coordinate checks',async()=>{
  const original=globalThis.fetch;
  const key=process.env.GOOGLE_MAPS_API_KEY,geocodingKey=process.env.GOOGLE_GEOCODING_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY='test-key';process.env.GOOGLE_GEOCODING_API_KEY='';
  const place={formattedAddress:'Test Road, Bengaluru 560048',types:['apartment_complex','point_of_interest'],
    location:{latitude:12.98,longitude:77.71},addressComponents:[{longText:'Unclassified component'},
      {longText:'Karnataka',types:['administrative_area_level_1']}]};
  try {
    globalThis.fetch=async()=>Response.json({places:[place]});
    const result=await verifyServiceAddress('Test Road, Bengaluru 560048');
    assert.equal(result.latitude,12.98);assert.equal(result.preferredLanguage,'kn');
    globalThis.fetch=async()=>Response.json({places:[place,place]});
    await assert.rejects(()=>verifyServiceAddress('Test Road, Bengaluru 560048'),UnresolvedAddressError);
    globalThis.fetch=async()=>Response.json({places:[{...place,location:{latitude:999,longitude:77}}]});
    await assert.rejects(()=>verifyServiceAddress('Test Road, Bengaluru 560048'));
    globalThis.fetch=async()=>Response.json({places:[place]});
    await assert.rejects(()=>verifyServiceAddress('Test Road, Bengaluru 560049'),UnresolvedAddressError);
  } finally {
    globalThis.fetch=original;
    if(key===undefined)delete process.env.GOOGLE_MAPS_API_KEY;else process.env.GOOGLE_MAPS_API_KEY=key;
    if(geocodingKey===undefined)delete process.env.GOOGLE_GEOCODING_API_KEY;else process.env.GOOGLE_GEOCODING_API_KEY=geocodingKey;
  }
});

test('product and structured evaluation send exactly the same Google query and exclude door details',async()=>{
  const original=globalThis.fetch,key=process.env.GOOGLE_MAPS_API_KEY,geocodingKey=process.env.GOOGLE_GEOCODING_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY='test-key';process.env.GOOGLE_GEOCODING_API_KEY='';
  const queries:string[]=[];
  globalThis.fetch=async(_url,init)=>{queries.push(JSON.parse(String(init?.body)).textQuery);return Response.json({places:[{
    formattedAddress:'5th Main Road, Bengaluru 560038',types:['route'],location:{latitude:12.97,longitude:77.6},
  }]});};
  try {
    const fields={addressDoor:'Flat PRIVATE-302',addressBuilding:'Test Building',addressStreet:'  5th   Main Road  ',addressAreaCity:'Indiranagar, Bengaluru, Karnataka',addressPinCode:'560038'};
    const product=validateServiceRequest({...fields,serviceType:'plumber',description:'Leaking tap',contactName:'Test User',contactPhone:'+919999900000',
      preferredDate:'2030-01-01',preferredTimeWindow:'any',bookingPermission:'approval',maxVisitFee:null,pinLocation:{latitude:12.97,longitude:77.6}});
    const [evaluation]=validateLocationCases([{id:'parity',...fields,expectedLocation:{latitude:12.97,longitude:77.6}}]);
    assert.equal(evaluation.address,product.serviceAddress);
    await verifyServiceAddress(product.serviceAddress);await verifyServiceAddress(evaluation.address);
    assert.deepEqual(queries,['Test Building, 5th Main Road, Indiranagar, Bengaluru, Karnataka 560038, India','Test Building, 5th Main Road, Indiranagar, Bengaluru, Karnataka 560038, India']);
    assert.equal(product.serviceAddress,'Flat PRIVATE-302\nTest Building\n5th Main Road\nIndiranagar, Bengaluru, Karnataka\n560038');
    assert.ok(queries.every(query=>!query.includes('PRIVATE-302')));
    assert.throws(()=>validateLocationCases([{id:'legacy',address:'Old one-line address',expectedLocation:{latitude:12,longitude:77}}]),/Old one-line/);
  }finally{
    globalThis.fetch=original;
    if(key===undefined)delete process.env.GOOGLE_MAPS_API_KEY;else process.env.GOOGLE_MAPS_API_KEY=key;
    if(geocodingKey===undefined)delete process.env.GOOGLE_GEOCODING_API_KEY;else process.env.GOOGLE_GEOCODING_API_KEY=geocodingKey;
  }
});

test('multiple Places results require one exact building name plus valid PIN, type and coordinates',async()=>{
  const original=globalThis.fetch,key=process.env.GOOGLE_MAPS_API_KEY,geocodingKey=process.env.GOOGLE_GEOCODING_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY='test-key';process.env.GOOGLE_GEOCODING_API_KEY='';
  const address='Plot II, G/7\nThe Avenida\nDorabji Tata Rd, AA II, New Town\nKolkata, West Bengal\n700160';
  const correct={displayName:{text:'The Avenida'},formattedAddress:'Dorabji Tata Rd, Kolkata 700160',
    types:['apartment_building','point_of_interest'],location:{latitude:22.5811736,longitude:88.4983224}};
  const other={...correct,displayName:{text:'Nearby Apartment'},location:{latitude:22.5808531,longitude:88.4985329}};
  try {
    globalThis.fetch=async()=>Response.json({places:[other,correct]});
    assert.equal((await verifyServiceAddress(address)).latitude,correct.location.latitude);
    for(const body of [{places:[correct,correct]}, {places:[other,other]},
      {places:[other,{...correct,formattedAddress:'Kolkata 700001'}]},
      {places:[other,{...correct,types:['locality']}]},
      {places:[other,correct],nextPageToken:'more'}]) {
      globalThis.fetch=async()=>Response.json(body);
      await assert.rejects(()=>verifyServiceAddress(address),UnresolvedAddressError);
    }
  }finally{
    globalThis.fetch=original;
    if(key===undefined)delete process.env.GOOGLE_MAPS_API_KEY;else process.env.GOOGLE_MAPS_API_KEY=key;
    if(geocodingKey===undefined)delete process.env.GOOGLE_GEOCODING_API_KEY;else process.env.GOOGLE_GEOCODING_API_KEY=geocodingKey;
  }
});

test('product candidate search keeps a correct building when Google has another page, and filters wrong PINs',async()=>{
  const original=globalThis.fetch,key=process.env.GOOGLE_MAPS_API_KEY,geocodingKey=process.env.GOOGLE_GEOCODING_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY='test-key';process.env.GOOGLE_GEOCODING_API_KEY='';
  const address='Plot No. II, G/7\nThe Avenida\nDorabji Tata Rod, AA II, New Town\nKolkata, West Bengal\n700160';
  const correct={id:'avenida',displayName:{text:'The Avenida'},formattedAddress:'Dorabji Tata Rd, Kolkata 700160',
    types:['apartment_building','point_of_interest'],location:{latitude:22.5811736,longitude:88.4983224}};
  const nearby={...correct,id:'tower-a',displayName:{text:'Avenida tower A'},location:{latitude:22.5808531,longitude:88.4985329}};
  try{
    globalThis.fetch=async()=>Response.json({places:[correct,nearby],nextPageToken:'more'});
    const choices=await findServiceAddressCandidates(address);
    assert.deepEqual(choices.map(choice=>choice.id),['avenida','tower-a']);
    assert.equal(choices[0].latitude,correct.location.latitude);
    const wrongPin=address.replace('700160','600018');
    assert.equal((await findServiceAddressCandidates(wrongPin).catch(error=>error instanceof UnresolvedAddressError?'unresolved':'unexpected')),'unresolved');
  }finally{
    globalThis.fetch=original;
    if(key===undefined)delete process.env.GOOGLE_MAPS_API_KEY;else process.env.GOOGLE_MAPS_API_KEY=key;
    if(geocodingKey===undefined)delete process.env.GOOGLE_GEOCODING_API_KEY;else process.env.GOOGLE_GEOCODING_API_KEY=geocodingKey;
  }
});
