import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './location-picker.css';

export type MapPoint = { latitude: number; longitude: number };
const initialCenter: MapPoint = { latitude: 12.9716, longitude: 77.5946 };

export function LocationMap({ point, candidates = [], onCandidate, onSelect }: {
  point: MapPoint | null; candidates?: (MapPoint & {id:string;name:string})[]; onCandidate?: (id:string)=>void; onSelect?: (point: MapPoint) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  const candidateSelect = useRef(onCandidate);candidateSelect.current=onCandidate;
  select.current = onSelect;
  const [tileError, setTileError] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    const view = L.map(container.current).setView([initialCenter.latitude, initialCenter.longitude], 12);
    map.current = view;
    L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).on('tileerror', () => setTileError(true)).addTo(view);
    layers.current = L.layerGroup().addTo(view);
    view.on('click', (event: L.LeafletMouseEvent) => select.current?.({ latitude: event.latlng.lat, longitude: event.latlng.lng }));
    const resize = new ResizeObserver(() => view.invalidateSize());
    resize.observe(container.current);
    return () => { resize.disconnect(); view.remove(); map.current = null; layers.current = null; };
  }, []);
  useEffect(() => {
    const view = map.current, group = layers.current;
    if (!view || !group) return;
    group.clearLayers();
    const points: L.LatLngTuple[] = [];
    for (const candidate of candidates) {
      const latlng: L.LatLngTuple=[candidate.latitude,candidate.longitude];points.push(latlng);
      const label=document.createElement("span");label.textContent=candidate.name;
      L.circleMarker(latlng,{radius:8,color:"#fff",weight:2,fillColor:"#b76b15",fillOpacity:1,bubblingMouseEvents:false}).bindTooltip(label).on("click",()=>candidateSelect.current?.(candidate.id)).addTo(group);
    }
    if (point) {
      const latlng: L.LatLngTuple = [point.latitude, point.longitude];
      points.push(latlng);
      L.circleMarker(latlng, { radius: 10, color: '#fff', weight: 3, fillColor: '#245e45', fillOpacity: 1 })
        .bindTooltip('Selected pin').addTo(group);
    }
    if (points.length > 1) view.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 });
    else if (points.length) view.setView(points[0], 17);
  }, [point, candidates]);
  return <><div ref={container} className="location-map" role="region" aria-label="Service location map" />
    {tileError && <p className="location-hint" role="status">Map tiles could not load. You can still enter coordinates below.</p>}</>;
}
