import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { AuthRequest } from '../auth/auth.guard';
import { Database } from '../database';
import { OperationsService } from '../operations/operations.service';
import { DestinationCoordinates, MatrixQueryDto, RouteQueryDto } from './routing.dto';

type Point = [number,number]; // longitude, latitude
type OsrmWaypoint = {location:Point;distance:number};
type OsrmResponse = {code:string;routes?:{distance:number;duration:number;geometry:{type:string;coordinates:Point[]}}[];waypoints?:OsrmWaypoint[];sources?:OsrmWaypoint[];destinations?:OsrmWaypoint[];distances?:(number|null)[][];durations?:(number|null)[][]};
const limitations='Driving estimates use mapped roads and do not include live traffic, flooding, landslides or emergency-vehicle privileges.';
const maxSnapMetres=1000;

@Injectable()
export class RoutingService {
  constructor(private readonly db:Database,private readonly ops:OperationsService) {}
  private endpoint():URL {
    let url:URL;
    try { url=new URL(process.env.OSRM_URL ?? 'http://127.0.0.1:5001'); } catch { throw new ServiceUnavailableException('Routing service is misconfigured'); }
    if(url.protocol!=='http:' || !['127.0.0.1','localhost','[::1]'].includes(url.hostname) || url.username || url.password || url.pathname!=='/' || url.search || url.hash) throw new ServiceUnavailableException('Routing service must use a local endpoint');
    return url;
  }
  private async facility(id:string):Promise<Point> {
    const result=await this.db.query<{lon:number;lat:number}>(`SELECT ST_X(l.geog::geometry) AS lon,ST_Y(l.geog::geometry) AS lat FROM core.facility f JOIN core.location l USING(location_id) WHERE f.facility_id=$1 AND f.facility_type IN ('fire_station','police_station','hospital','relief_camp') AND l.geog IS NOT NULL`,[id]);
    const point=result.rows[0];if(!point)throw new NotFoundException('Facility location not found');return [point.lon,point.lat];
  }
  private async destination(actor:AuthRequest['user'],incidentId?:string,destination?:DestinationCoordinates):Promise<Point> {
    if(Boolean(incidentId)===Boolean(destination))throw new BadRequestException('Specify exactly one incident or destination');
    if(destination)return [destination.longitude,destination.latitude];
    const incident=await this.ops.incident(actor,incidentId!);
    const location=incident.data.location as {type?:string;coordinates?:number[]}|null;
    if(location?.type!=='Point'||!Array.isArray(location.coordinates)||location.coordinates.length<2)throw new NotFoundException('Incident location not found');
    return [location.coordinates[0],location.coordinates[1]];
  }
  private async call(path:string):Promise<OsrmResponse> {
    let response:Response;
    try { response=await fetch(new URL(path,this.endpoint()),{signal:AbortSignal.timeout(5000),redirect:'error'}); }
    catch { throw new ServiceUnavailableException('Routing service unavailable'); }
    let result:OsrmResponse;try {result=await response.json() as OsrmResponse;}catch{throw new ServiceUnavailableException('Routing service returned an invalid response');}
    if(result.code==='NoSegment')throw new UnprocessableEntityException('A location is more than 1 km from a routable road or outside the covered area');
    if(['NoRoute','NoTable'].includes(result.code))throw new UnprocessableEntityException('No connected road route was found');
    if(!response.ok || result.code!=='Ok')throw new ServiceUnavailableException('Routing service could not complete the request');
    return result;
  }
  async route(actor:AuthRequest['user'],dto:RouteQueryDto) {
    const [origin,destination]=await Promise.all([this.facility(dto.facilityId),this.destination(actor,dto.incidentId,dto.destination)]);
    const result=await this.call(`/route/v1/driving/${origin.join(',')};${destination.join(',')}?overview=full&geometries=geojson&steps=false&radiuses=${maxSnapMetres};${maxSnapMetres}`);
    const route=result.routes?.[0];if(!route || route.geometry?.type!=='LineString' || !Array.isArray(route.geometry.coordinates) || !Number.isFinite(route.distance) || !Number.isFinite(route.duration))throw new ServiceUnavailableException('Routing service returned an invalid route');
    return {data:{distanceMetres:route.distance,durationSeconds:route.duration,geometry:route.geometry,snapDistancesMetres:result.waypoints?.map(w=>w.distance),limitations}};
  }
  async matrix(actor:AuthRequest['user'],dto:MatrixQueryDto) {
    const [origins,destination]=await Promise.all([Promise.all(dto.facilityIds.map(id=>this.facility(id))),this.destination(actor,dto.incidentId,dto.destination)]);
    const points=[...origins,destination],sources=origins.map((_,i)=>i).join(';'),radii=points.map(()=>maxSnapMetres).join(';');
    const result=await this.call(`/table/v1/driving/${points.map(p=>p.join(',')).join(';')}?sources=${sources}&destinations=${origins.length}&annotations=distance,duration&radiuses=${radii}`);
    if(!Array.isArray(result.distances)||!Array.isArray(result.durations)||result.distances.length!==origins.length||result.durations.length!==origins.length)throw new ServiceUnavailableException('Routing service returned an invalid matrix');
    return {data:{results:dto.facilityIds.map((facilityId,i)=>({facilityId,distanceMetres:result.distances![i]?.[0]??null,durationSeconds:result.durations![i]?.[0]??null})),snapDistancesMetres:{sources:result.sources?.map(w=>w.distance),destination:result.destinations?.[0]?.distance},limitations}};
  }
}
