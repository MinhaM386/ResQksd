import { useEffect, useId, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet.markercluster'
import { MapContainer, TileLayer, useMap, useMapEvents, CircleMarker, Polyline } from 'react-leaflet'
import { request } from './api'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'

export type MapRow = Record<string, unknown>
export type MapCategory = 'fire' | 'police' | 'hospital' | 'camp' | 'incident'
export type MapPoint = { row: MapRow; category: MapCategory }
const labels:Record<MapCategory,string> = {fire:'Fire stations',police:'Police stations',hospital:'Hospitals',camp:'Relief camps',incident:'Incidents'}
const colors:Record<MapCategory,string> = {fire:'#c44b35',police:'#365fa0',hospital:'#9c4889',camp:'#317b55',incident:'#bb761d'}
const district:L.LatLngBoundsExpression = [[12.1,74.7],[12.9,75.6]]
const tileUrl = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const attribution = import.meta.env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

function coordinates(row:MapRow):[number,number] | null {
  const geo=row.location as {type?:string;coordinates?:unknown} | null
  const xy=geo?.coordinates
  if (geo?.type!=='Point' || !Array.isArray(xy) || xy.length<2 || typeof xy[0]!=='number' || typeof xy[1]!=='number' || !Number.isFinite(xy[0]) || !Number.isFinite(xy[1]) || Math.abs(xy[0])>180 || Math.abs(xy[1])>90) return null
  return [xy[1],xy[0]]
}

function pointKey(point:MapPoint){return `${point.category}:${String(point.row.id)}`}
type MapTarget = {key:string;sequence:number}
type MapView = {center:L.LatLng;zoom:number}

function Clusters({points,target}:{points:MapPoint[];target:MapTarget|null}) {
  const map=useMap()
  useEffect(()=>{
    const cluster=L.markerClusterGroup({maxClusterRadius:42})
    let targetMarker:L.Marker | undefined
    for(const {row,category} of points){
      const pos=coordinates(row); if(!pos)continue
      const icon=L.divIcon({className:'map-marker-wrapper',html:`<span class="map-marker" style="background:${colors[category]}">${labels[category][0]}</span>`,iconSize:[30,30],iconAnchor:[15,15]})
      const marker=L.marker(pos,{icon,title:String(row.name || labels[category]),keyboard:true})
      if(target?.key===pointKey({row,category}))targetMarker=marker
      const box=document.createElement('div'), title=document.createElement('strong')
      title.textContent=String(row.name || (category==='incident'?'Authorized incident':labels[category]));box.append(title)
      const fields:Record<MapCategory,[string,string][]>={fire:[['reported_operational_vehicle_count','Source-reported vehicles']],police:[['station_type','Station type']],hospital:[['available_24_7_source_text','Source 24-hour service'],['ambulance_source_text','Source ambulance'],['emergency_beds_source_text','Source emergency beds']],camp:[['capacity_people','Capacity'],['capacity_source_text','Source capacity']],incident:[['severity','Severity'],['verification_status','Verification'],['current_status','Status']]}
      const kind=document.createElement('p');kind.textContent=labels[category];box.append(kind)
      for(const [key,label] of fields[category]) if(row[key]!==null && row[key]!==undefined && row[key]!==''){const p=document.createElement('p');p.textContent=`${label}: ${String(row[key])}`;box.append(p)}
      const note=document.createElement('p');note.textContent=category==='incident'?'Only incidents authorized for your role are shown.':'Operational availability: unknown unless separately reported.';box.append(note)
      if(category==='camp' && typeof row.id==='string'){
        const status=document.createElement('p');status.textContent='Camp status: loading…';box.append(status)
        marker.on('popupopen',()=>{void request<{data:{status:string|null;recorded_at:string|null}}>(`/relief-camps/${encodeURIComponent(String(row.id))}/status`).then(result=>{status.textContent=result.data.status?`Latest reported camp status: ${result.data.status}${result.data.recorded_at?` (${result.data.recorded_at})`:''}`:'Camp status: unknown'}).catch(()=>{status.textContent='Camp status: unavailable'})})
      }
      marker.bindPopup(box,{autoPanPaddingTopLeft:[60,60],autoPanPaddingBottomRight:[20,20]});cluster.addLayer(marker)
    }
    map.addLayer(cluster)
    let active=true
    if(targetMarker){const marker=targetMarker;cluster.zoomToShowLayer(marker,()=>{if(active)marker.openPopup()})}
    return()=>{active=false;map.removeLayer(cluster)}
  },[map,points,target])
  return null
}
function MapActions({selection,onSelect,fit,mapRef,restore}:{selection?:[number,number] | null;onSelect?:(lat:number,lon:number)=>void;fit:number;mapRef:React.RefObject<L.Map|null>;restore:{view:MapView;sequence:number}|null}){
  const map=useMapEvents({click(e){onSelect?.(e.latlng.lat,e.latlng.lng)}})
  useEffect(()=>{mapRef.current=map;return()=>{mapRef.current=null}},[map,mapRef])
  useEffect(()=>{if(fit)map.fitBounds(district)},[map,fit])
  useEffect(()=>{if(restore){map.stop();map.closePopup();map.setView(restore.view.center,restore.view.zoom,{animate:false})}},[map,restore])
  return selection?<CircleMarker center={selection} radius={9} pathOptions={{color:'#194e38',fillOpacity:0.8}}/>:null
}
function RouteView({coordinates}:{coordinates:[number,number][]}){
  const map=useMap()
  useEffect(()=>{if(coordinates.length)map.fitBounds(L.latLngBounds(coordinates.map(([lon,lat])=>[lat,lon])),{paddingTopLeft:[60,60],paddingBottomRight:[25,25],maxZoom:16})},[map,coordinates])
  return <Polyline positions={coordinates.map(([lon,lat]):[number,number]=>[lat,lon])} pathOptions={{color:'#236ab0',weight:5}}/>
}
export default function InteractiveMap({points=[],selection,onSelect,compact=false,routing=false,routeIntent}:{points?:MapPoint[];selection?:[number,number] | null;onSelect?:(lat:number,lon:number)=>void;compact?:boolean;routing?:boolean;routeIntent?:{facilityId:string;incidentId:string;label:string;sequence:number}|null}) {
  const [enabled,setEnabled]=useState<Record<MapCategory,boolean>>({fire:true,police:true,hospital:true,camp:true,incident:true})
  const [search,setSearch]=useState(''),[fit,setFit]=useState(0),[tileError,setTileError]=useState(false),[target,setTarget]=useState<MapTarget|null>(null),[restore,setRestore]=useState<{view:MapView;sequence:number}|null>(null),[open,setOpen]=useState(false)
  const mapRef=useRef<L.Map|null>(null),previous=useRef<{view:MapView;layers:Record<MapCategory,boolean>}|null>(null),sequence=useRef(0),searchId=useId()
  const [facilityId,setFacilityId]=useState(()=>routeIntent?.facilityId??''),[incidentId,setIncidentId]=useState(()=>routeIntent?.incidentId??''),[manual,setManual]=useState(false),[destination,setDestination]=useState<[number,number]|null>(null),[route,setRoute]=useState<{distanceMetres:number;durationSeconds:number;geometry:{type:string;coordinates:[number,number][]};limitations:string}|null>(null),[routeError,setRouteError]=useState(''),[routeBusy,setRouteBusy]=useState(()=>Boolean(routing&&routeIntent))
  useEffect(()=>{if(!routing||!routeIntent)return;let active=true;void request<{data:NonNullable<typeof route>}>('/routing/route',{method:'POST',body:JSON.stringify({facilityId:routeIntent.facilityId,incidentId:routeIntent.incidentId})}).then(response=>{if(active)setRoute(response.data)}).catch(error=>{if(active)setRouteError(error instanceof Error?error.message:'Route unavailable')}).finally(()=>{if(active)setRouteBusy(false)});return()=>{active=false}},[routing,routeIntent])
  const filtered=useMemo(()=>points.filter(p=>enabled[p.category] && coordinates(p.row)),[points,enabled])
  const matches=useMemo(()=>{const term=search.trim().toLocaleLowerCase();return term?points.filter(p=>p.category!=='incident' && typeof p.row.name==='string' && p.row.name.toLocaleLowerCase().includes(term) && coordinates(p.row)):[]},[points,search])
  function clearSearch(){setSearch('');setOpen(false);setTarget(null);if(previous.current){setEnabled(previous.current.layers);setRestore({view:previous.current.view,sequence:++sequence.current});previous.current=null}}
  function choose(point:MapPoint){
    if(!previous.current && mapRef.current)previous.current={view:{center:mapRef.current.getCenter(),zoom:mapRef.current.getZoom()},layers:{...enabled}}
    setEnabled(value=>({...value,[point.category]:true}));setSearch(String(point.row.name));setOpen(false);setRestore(null);setTarget({key:pointKey(point),sequence:++sequence.current})
  }
  async function calculateRoute(){
    setRoute(null);setRouteError('');if(!facilityId || (!manual&&!incidentId) || (manual&&!destination)){setRouteError('Select a facility and an incident or map destination.');return}
    setRouteBusy(true)
    try { const response=await request<{data:NonNullable<typeof route>}>('/routing/route',{method:'POST',body:JSON.stringify({facilityId,...(manual?{destination:{latitude:destination![0],longitude:destination![1]}}:{incidentId})})});setRoute(response.data) }
    catch(e){setRouteError(e instanceof Error?e.message:'Route unavailable')}
    finally{setRouteBusy(false)}
  }
  return <div className="interactive-map">
    {!onSelect && <div className="map-controls"><div className="map-search"><label htmlFor={searchId}>Search locations</label><div className="map-search-input"><input id={searchId} value={search} onFocus={()=>setOpen(true)} onChange={e=>{if(!e.target.value){clearSearch();return}setSearch(e.target.value);setOpen(true)}} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false)}}} placeholder="Search facility names" aria-expanded={open&&!!search.trim()} aria-controls={`${searchId}-results`} autoComplete="off"/><button type="button" onClick={clearSearch} disabled={!search} aria-label="Clear location search">Clear</button></div>{open&&!!search.trim()&&<div id={`${searchId}-results`} className="map-search-results">{matches.length?<ul>{matches.map(point=><li key={pointKey(point)}><button type="button" onClick={()=>choose(point)}><strong>{String(point.row.name)}</strong><span>{labels[point.category]}{point.row.locality?` · ${String(point.row.locality)}`:''}</span></button></li>)}</ul>:<p role="status">No matching facilities found.</p>}</div>}</div><fieldset><legend>Map layers</legend>{(Object.keys(labels) as MapCategory[]).map(k=><label key={k}><input type="checkbox" checked={enabled[k]} onChange={e=>setEnabled({...enabled,[k]:e.target.checked})}/><span style={{color:colors[k]}}>●</span> {labels[k]}</label>)}</fieldset></div>}
    <button type="button" className="outline map-fit" onClick={()=>setFit(v=>v+1)}>Fit to district</button>
    {routing&&routeIntent&&<p className="map-hint">Route requested for {routeIntent.label} and incident {routeIntent.incidentId}.</p>}
    {routing&&<section className="map-routing" aria-label="Road routing"><h3>Road route</h3><label>Starting facility<select disabled={routeBusy} value={facilityId} onChange={e=>{setFacilityId(e.target.value);setRoute(null)}}><option value="">Select facility</option>{points.filter(p=>p.category!=='incident'&&coordinates(p.row)).map(p=>{const facility=String(p.row.facility_id||p.row.id);return <option key={pointKey(p)} value={facility}>{String(p.row.name)} — {labels[p.category]}</option>})}</select></label><label>Destination type<select disabled={routeBusy} value={manual?'manual':'incident'} onChange={e=>{setManual(e.target.value==='manual');setRoute(null);setRouteError('')}}><option value="incident">Authorized incident</option><option value="manual">Choose on map</option></select></label>{manual?<p>{destination?`Selected: ${destination[0].toFixed(6)}, ${destination[1].toFixed(6)}`:'Click the map to select a destination.'}</p>:<label>Incident<select disabled={routeBusy} value={incidentId} onChange={e=>{setIncidentId(e.target.value);setRoute(null)}}><option value="">Select incident</option>{points.filter(p=>p.category==='incident'&&coordinates(p.row)).map(p=><option key={pointKey(p)} value={String(p.row.id)}>{String(p.row.id)} · {String(p.row.current_status||'unknown')}</option>)}</select></label>}<div className="map-route-actions"><button type="button" className="outline" disabled={routeBusy} onClick={()=>void calculateRoute()}>{routeBusy?'Calculating…':'Calculate route'}</button><button type="button" className="outline" disabled={routeBusy} onClick={()=>{setRoute(null);setRouteError('');setDestination(null)}}>Clear route</button></div>{routeError&&<p className="live-error" role="alert">{routeError}</p>}{route&&<p role="status">{(route.distanceMetres/1000).toFixed(1)} km · {Math.round(route.durationSeconds/60)} minutes. {route.limitations}</p>}</section>}
    {onSelect&&<p className="map-hint">Tap the map to choose a location; adjust coordinates below if needed.</p>}
    {tileError&&<p className="map-tile-warning" role="status">Map tiles could not be loaded. Coordinates and markers remain available; check your connection.</p>}
    <MapContainer bounds={district} className={compact?'leaflet-map compact':'leaflet-map'} scrollWheelZoom={false} aria-label={onSelect?'Choose incident location':'District map'}>
      <TileLayer url={tileUrl} attribution={attribution} eventHandlers={{tileerror:()=>setTileError(true)}}/>
      {!onSelect&&<Clusters points={filtered} target={target}/>}<MapActions selection={onSelect?selection:(manual?destination:null)} onSelect={onSelect??(routing&&manual&&!routeBusy?((lat,lon)=>{setDestination([lat,lon]);setRoute(null)}):undefined)} fit={fit} mapRef={mapRef} restore={restore}/>{route&&<RouteView coordinates={route.geometry.coordinates}/>}
    </MapContainer>
    <p className="map-hint">Map tiles are requested from the configured provider, which can see your IP address and the map area viewed. Incident details and search text are not sent to the provider.</p>
    {!onSelect&&<p className="map-hint">{filtered.length} mapped locations shown from the loaded records (up to 100 incidents). Source details may be unverified; no routing is provided.</p>}
  </div>
}
