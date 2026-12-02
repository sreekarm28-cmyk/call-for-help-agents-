import {useState} from 'react';
import {LocationMap} from './location-map';
import type {ServiceLocationReview as Review} from './use-service-location';

export function ServiceLocationReview({review,disabled,onEdit}:{review:Review;disabled:boolean;onEdit:()=>void}){
  const [expanded,setExpanded]=useState(false),[latitude,setLatitude]=useState(''),[longitude,setLongitude]=useState(''),[coordinateError,setCoordinateError]=useState(''),[locating,setLocating]=useState(false);
  const multiple=review.candidates.length>1;
  if(review.status==='idle')return <section className="service-location-review"><strong>Service location</strong><p className="location-hint">Enter your street, area/city and PIN. The map will appear here.</p></section>;
  if(review.status==='loading')return <section className="service-location-review" role="status">Checking your address…</section>;
  if(review.status==='error')return <section className="service-location-review"><p role="alert">{review.error}</p><button type="button" disabled={disabled} onClick={review.retry}>Try again</button></section>;
  return <section className="service-location-review" aria-label="Confirm service location">
    <div className="location-review-heading"><strong>{review.reused?'Using your saved location':multiple?'Which address is yours?':'Check your service location'}</strong>
      <button type="button" disabled={disabled} aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Compact map':'Larger map'}</button></div>
    {multiple&&<div className="location-candidate-list" role="radiogroup" aria-label="Google address matches">{review.candidates.map(candidate=><label key={candidate.id}>
      <input type="radio" name="addressCandidate" disabled={disabled} checked={review.selectedId===candidate.id} onChange={()=>review.select(candidate.id)}/>
      <span><strong>{candidate.name}</strong><small>{candidate.formattedAddress}</small></span></label>)}</div>}
    <div className={expanded?'inline-location-map expanded':'inline-location-map'}><LocationMap point={review.pin}
      candidates={review.candidates} onCandidate={disabled?undefined:review.select} onSelect={disabled?undefined:review.setPin}/></div>
    {review.selected&&<p className="location-hint">{review.selected.formattedAddress}</p>}
    <p className="location-hint">Click the map to adjust your pin. The final button confirms this location and submits your request.</p>
    <div className="location-review-tools"><button type="button" disabled={disabled} onClick={onEdit}>None of these — edit address</button>
      <button type="button" disabled={disabled} onClick={review.retry}>Look up again</button>
      <button type="button" disabled={disabled||locating} onClick={()=>{
        if(!navigator.geolocation){setCoordinateError('Device location is unavailable. Adjust the pin on the map.');return;}
        setLocating(true);navigator.geolocation.getCurrentPosition(result=>{setLocating(false);setCoordinateError('');review.setPin({latitude:result.coords.latitude,longitude:result.coords.longitude});},()=>{setLocating(false);setCoordinateError('Could not get device location. Adjust the pin on the map.');},{timeout:10000,maximumAge:0});
      }}>{locating?'Locating…':'Use my location'}</button>
      {review.selected&&<a href={`https://www.google.com/maps/search/?api=1&query=${review.selected.latitude},${review.selected.longitude}`} target="_blank" rel="noreferrer">View on Google Maps</a>}</div>
    <details><summary>Enter exact pin coordinates</summary><div className="location-coordinate-fields">
      <label>Latitude<input aria-label="Pin latitude" value={latitude} onChange={event=>setLatitude(event.target.value)} inputMode="decimal"/></label>
      <label>Longitude<input aria-label="Pin longitude" value={longitude} onChange={event=>setLongitude(event.target.value)} inputMode="decimal"/></label>
      <button type="button" disabled={disabled} onClick={()=>{const lat=Number(latitude),lng=Number(longitude);if(!latitude.trim()||!longitude.trim()||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180){setCoordinateError('Enter valid coordinates.');return;}setCoordinateError('');review.setPin({latitude:lat,longitude:lng});}}>Use pin</button>
    </div></details>
    {coordinateError&&<p role="alert">{coordinateError}</p>}
    {review.distance!==null&&review.distance>500&&<fieldset className="inline-location-conflict"><legend>Your pin is {(review.distance/1000).toFixed(2)} km from the selected address. Which should we use?</legend>
      <label><input type="radio" name="locationSource" disabled={disabled} checked={review.choice==='pin'} onChange={()=>review.choose('pin')}/>Use my pin</label>
      <label><input type="radio" name="locationSource" disabled={disabled} checked={review.choice==='address'} onChange={()=>review.choose('address')}/>Use the address location</label></fieldset>}
    {!review.selected&&<p className="location-hint" role="status">Edit the address or select a matching result before submitting.</p>}
  </section>;
}
