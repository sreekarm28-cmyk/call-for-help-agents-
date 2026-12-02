import {useEffect,useRef,useState} from 'react';
import type {MapPoint} from './location-map';

export type AddressFields={addressDoor:string;addressBuilding:string;addressStreet:string;addressAreaCity:string;addressPinCode:string};
export type LocationCandidate=MapPoint & {id:string;name:string;formattedAddress:string};
type ReviewState={key:string;status:'idle'|'loading'|'ready'|'error';error:string;candidates:LocationCandidate[];
  proof:string;expiresAt:number;selectedId:string|null;pin:MapPoint|null;choice:'pin'|'address'|null;reused:boolean};
const empty=(key:string):ReviewState=>({key,status:'idle',error:'',candidates:[],proof:'',expiresAt:0,selectedId:null,pin:null,choice:null,reused:false});
export function useServiceLocation(fields:AddressFields){
  const key=JSON.stringify([fields.addressBuilding,fields.addressStreet,fields.addressAreaCity,fields.addressPinCode].map(value=>value.trim().replace(/\s+/g,' ')));
  const [state,setState]=useState(()=>empty(key)),[refresh,setRefresh]=useState(0);
  const input=useRef(fields);input.current=fields;
  useEffect(()=>{
    const data=input.current;
    if(!data.addressStreet.trim()||!data.addressAreaCity.trim()||!/^\d{6}$/.test(data.addressPinCode)){setState(empty(key));return;}
    const controller=new AbortController();setState({...empty(key),status:'loading'});
    const timer=setTimeout(async()=>{
      try{
        const response=await fetch('/api/service-location',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},
          body:JSON.stringify({...input.current,refresh:refresh>0})});
        const result=await response.json();if(!response.ok)throw Error(result.error??'Could not check this address.');
        if(controller.signal.aborted)return;
        const candidate=result.candidates.length===1?result.candidates[0]:null;
        setState({key,status:'ready',error:'',candidates:result.candidates,proof:result.proof,expiresAt:result.expiresAt,
          selectedId:candidate?.id??null,pin:result.savedPin??(candidate?{latitude:candidate.latitude,longitude:candidate.longitude}:null),
          choice:result.savedChoice??null,reused:result.reused});
      }catch(error){if(!controller.signal.aborted)setState({...empty(key),status:'error',error:(error as Error).message});}
    },700);
    return()=>{clearTimeout(timer);controller.abort();};
  },[key,refresh]);
  const current=state.key===key?state:empty(key);
  const selected=current.candidates.find(candidate=>candidate.id===current.selectedId);
  // Used only for the inline UX. The backend recomputes this independently.
  const distance=selected&&current.pin?distanceMetres(selected,current.pin):null;
  const canSubmit=current.status==='ready'&&!!selected&&!!current.pin&&current.expiresAt>Date.now()
    &&(distance!==null&&distance<=500||current.choice!==null);
  return {...current,selected,distance,canSubmit,
    select(id:string){setState(previous=>{const candidate=previous.candidates.find(value=>value.id===id);return candidate?{...previous,selectedId:id,pin:{latitude:candidate.latitude,longitude:candidate.longitude},choice:null}:previous;});},
    setPin(pin:MapPoint){setState(previous=>previous.key===key?({...previous,pin,choice:null}):previous);},
    choose(choice:'pin'|'address'){setState(previous=>({...previous,choice}));},
    clearSelection(){setState(previous=>({...previous,selectedId:null,pin:null,choice:null}));},
    retry(){setRefresh(value=>value+1);},
  };
}
function distanceMetres(a:MapPoint,b:MapPoint){
  const radians=(value:number)=>value*Math.PI/180;
  const h=Math.sin(radians(b.latitude-a.latitude)/2)**2+Math.cos(radians(a.latitude))*Math.cos(radians(b.latitude))*Math.sin(radians(b.longitude-a.longitude)/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
export type ServiceLocationReview=ReturnType<typeof useServiceLocation>;
