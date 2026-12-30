import { ConflictException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { Database } from '../src/database';
import { OperationsService } from '../src/operations/operations.service';
import { RoutingService } from '../src/routing/routing.service';
import { AuthRequest } from '../src/auth/auth.guard';
import { CandidateRow, freshness, RecommendationsService, suitability } from '../src/recommendations/recommendations.service';

const now=Date.parse('2026-12-28T12:00:00Z');
const actor={id:'user',roles:['DEOC_COORDINATOR']} as AuthRequest['user'];
function row(overrides:Partial<CandidateRow>={}):CandidateRow{return {id:'a',kind:'vehicle',name:'Mini Water Tender',department_id:'dept',department_code:'FIRE_RESCUE',facility_id:'facility',facility_type:'fire_station',has_location:true,condition_status:'fit',reported_status:'available',available_quantity:null,unit_code:null,reported_at:new Date(now-5*60000),last_released_at:null,...overrides};}

describe('recommendation policy',()=>{
  it('distinguishes fresh, stale, unknown, future and post-release reports',()=>{
    expect(freshness(row(),'high',now).state).toBe('fresh');
    expect(freshness(row({reported_at:new Date(now-31*60000)}),'high',now).state).toBe('stale');
    expect(freshness(row({reported_at:new Date(now-31*60000)}),'low',now).state).toBe('fresh');
    expect(freshness(row({reported_at:null}),'low',now).state).toBe('unknown');
    expect(freshness(row({reported_at:new Date(now+1)}),'low',now).state).toBe('unknown');
    expect(freshness(row({last_released_at:new Date(now-1000)}),'low',now).state).toBe('stale');
    expect(freshness(row({reported_status:'unknown'}),'high',now).state).toBe('unknown');
  });
  it('never upgrades unknown labels or kind to verified capabilities',()=>{
    expect(suitability('FIRE',row()).state).toBe('type_match');
    expect(suitability('FIRE',row({name:'Unclassified vehicle'})).state).toBe('unknown');
    expect(suitability('FLOOD',row({kind:'boat'}))).toMatchObject({state:'type_match',capabilityVerified:false});
    expect(suitability('MEDICAL',row({name:'Ambulance'})).state).toBe('type_match');
    expect(suitability('FIRE',row({name:'Ambulance'})).state).toBe('type_match');
    expect(suitability('OTHER',row()).state).toBe('unknown');
  });
});

describe('RecommendationsService',()=>{
  const db={query:jest.fn()},ops={incident:jest.fn()},routing={matrix:jest.fn()};let service:RecommendationsService;
  beforeEach(()=>{
    jest.spyOn(Date,'now').mockReturnValue(now);jest.clearAllMocks();
    ops.incident.mockResolvedValue({data:{category_id:'category',severity:'high',verification_status:'verified',current_status:'active',location:{type:'Point',coordinates:[75,12.5]}}});
    db.query.mockImplementation((sql:string)=>sql.includes('ref.incident_category')?Promise.resolve({rows:[{code:'FIRE'}]}):Promise.resolve({rows:[row({id:'slow',facility_id:'f1'}),row({id:'fast',facility_id:'f2'}),row({id:'stale',reported_at:new Date(now-45*60000)}),row({id:'unknown',name:'Jeep'}),row({id:'no-location',facility_id:null,has_location:false})]}));
    routing.matrix.mockImplementation(async(_actor:AuthRequest['user'],dto:{facilityIds:string[]})=>({data:{results:[{distanceMetres:dto.facilityIds[0]==='f2'?900:2000,durationSeconds:dto.facilityIds[0]==='f2'?60:120}]}}));
    service=new RecommendationsService(db as unknown as Database,ops as unknown as OperationsService,routing as unknown as RoutingService);
  });
  afterEach(()=>jest.restoreAllMocks());
  it('orders road-routed matches by travel time, separates unknowns, and scopes departments',async()=>{
    const response=await service.forIncident(actor,'incident');
    expect(response.data.recommendations.map(x=>x.id)).toEqual(['fast','slow']);
    expect(response.data.requiresReview.find(x=>x.id==='stale')?.availability.state).toBe('stale');
    expect(response.data.requiresReview.find(x=>x.id==='unknown')?.suitability.state).toBe('unknown');
    expect(response.data.requiresReview.find(x=>x.id==='no-location')?.route.status).toBe('missing_location');
    expect(response.data.recommendations[0].suitability.capabilityVerified).toBe(false);
    expect(db.query.mock.calls[1][1]).toEqual(['user',true,501]);
    await service.forIncident({id:'field',roles:['FIRE_RESCUE']},'incident');expect(db.query.mock.calls[3][1]).toEqual(['field',false,501]);
  });
  it('stops before resource lookup when incident visibility fails',async()=>{
    ops.incident.mockRejectedValue(new NotFoundException());await expect(service.forIncident(actor,'hidden')).rejects.toBeInstanceOf(NotFoundException);expect(db.query).not.toHaveBeenCalled();
  });
  it('rejects incidents not eligible for manual dispatch',async()=>{
    ops.incident.mockResolvedValue({data:{verification_status:'unverified',current_status:'reported'}});await expect(service.forIncident(actor,'incident')).rejects.toBeInstanceOf(ConflictException);
  });
  it('can include matches from multiple relevant departments without asserting capabilities',async()=>{
    db.query.mockImplementation((sql:string)=>sql.includes('ref.incident_category')?Promise.resolve({rows:[{code:'FIRE'}]}):Promise.resolve({rows:[row({id:'fire',facility_id:'f1'}),row({id:'health',name:'Ambulance',department_code:'HEALTH',department_id:'health-dept',facility_id:'f2'})]}));
    const result=await service.forIncident(actor,'incident');
    expect(result.data.recommendations.map(x=>x.department.code)).toEqual(['HEALTH','FIRE_RESCUE']);
    expect(result.data.recommendations.every(x=>x.suitability.capabilityVerified===false)).toBe(true);
  });
  it('never treats missing routes or OSRM failures as ranked estimates',async()=>{
    routing.matrix.mockRejectedValue(new ServiceUnavailableException());const response=await service.forIncident(actor,'incident');
    expect(response.data.recommendations).toHaveLength(0);expect(response.data.requiresReview.find(x=>x.id==='fast')?.route).toMatchObject({status:'unavailable',durationSeconds:null,distanceMetres:null});
    routing.matrix.mockRejectedValue(new UnprocessableEntityException());const second=await service.forIncident(actor,'incident');expect(second.data.requiresReview.find(x=>x.id==='fast')?.route.status).toBe('unroutable');
  });
  it('reports candidate and routing limits instead of implying complete coverage',async()=>{
    const many=Array.from({length:501},(_,i)=>row({id:String(i).padStart(4,'0'),facility_id:`facility-${i}`}));
    db.query.mockImplementation((sql:string)=>sql.includes('ref.incident_category')?Promise.resolve({rows:[{code:'FIRE'}]}):Promise.resolve({rows:many}));
    const result=await service.forIncident(actor,'incident');expect(result.data.meta.candidatesTruncated).toBe(true);
    expect(result.data.meta.routingFacilitiesChecked).toBe(40);expect(result.data.meta.routingFacilitiesSkipped).toBe(460);
    expect(result.data.requiresReview.filter(x=>x.route.status==='not_checked')).toHaveLength(460);
  });
});
