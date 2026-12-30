import { BadRequestException, NotFoundException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { RoutingService } from '../src/routing/routing.service';
import { Database } from '../src/database';
import { OperationsService } from '../src/operations/operations.service';
import { AuthRequest } from '../src/auth/auth.guard';

describe('RoutingService',()=>{
  const actor={id:'user',roles:['CITIZEN']} as AuthRequest['user'];
  const db={query:jest.fn()},ops={incident:jest.fn()};
  let service:RoutingService;
  beforeEach(()=>{jest.clearAllMocks();delete process.env.OSRM_URL;service=new RoutingService(db as unknown as Database,ops as unknown as OperationsService);db.query.mockResolvedValue({rows:[{lon:74.98,lat:12.5}]});ops.incident.mockResolvedValue({data:{location:{type:'Point',coordinates:[75.1,12.3]}}});});
  afterEach(()=>{jest.restoreAllMocks();delete process.env.OSRM_URL;});
  it('uses authorized incident coordinates and returns road geometry in lon/lat order',async()=>{
    const fetchMock=jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({code:'Ok',routes:[{distance:1000,duration:120,geometry:{type:'LineString',coordinates:[[74.98,12.5],[75.1,12.3]]}}],waypoints:[{distance:1},{distance:2}]}),{status:200}));
    const result=await service.route(actor,{facilityId:'facility',incidentId:'incident'});
    expect(ops.incident).toHaveBeenCalledWith(actor,'incident');expect(result.data.geometry.coordinates[0]).toEqual([74.98,12.5]);
    expect(new URL(String(fetchMock.mock.calls[0][0])).origin).toBe('http://127.0.0.1:5001');
    expect(String(fetchMock.mock.calls[0][0])).toContain('74.98,12.5;75.1,12.3');expect(String(fetchMock.mock.calls[0][0])).toContain('radiuses=1000;1000');
  });
  it('does not query OSRM for an unauthorized incident',async()=>{
    ops.incident.mockRejectedValue(new NotFoundException());const call=jest.spyOn(global,'fetch');
    await expect(service.route(actor,{facilityId:'facility',incidentId:'hidden'})).rejects.toBeInstanceOf(NotFoundException);expect(call).not.toHaveBeenCalled();
  });
  it('rejects ambiguous destinations',async()=>{await expect(service.route(actor,{facilityId:'facility',incidentId:'id',destination:{latitude:12,longitude:75}})).rejects.toBeInstanceOf(BadRequestException)});
  it('does not replace unreachable routes with straight-line values',async()=>{
    jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({code:'NoSegment'}),{status:400}));
    await expect(service.route(actor,{facilityId:'facility',destination:{latitude:12,longitude:75}})).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
  it('reports disconnected roads without a straight-line fallback',async()=>{
    jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({code:'NoRoute'}),{status:400}));
    await expect(service.route(actor,{facilityId:'facility',destination:{latitude:12,longitude:75}})).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
  it('reports routing service failures',async()=>{
    jest.spyOn(global,'fetch').mockRejectedValue(new Error('timeout'));
    await expect(service.route(actor,{facilityId:'facility',destination:{latitude:12,longitude:75}})).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('rejects nonlocal OSRM configuration',async()=>{process.env.OSRM_URL='http://example.com';await expect(service.route(actor,{facilityId:'facility',destination:{latitude:12,longitude:75}})).rejects.toBeInstanceOf(ServiceUnavailableException)});
  it('preserves unreachable matrix entries as null',async()=>{
    jest.spyOn(global,'fetch').mockResolvedValue(new Response(JSON.stringify({code:'Ok',distances:[[null]],durations:[[null]]}),{status:200}));
    const result=await service.matrix(actor,{facilityIds:['facility'],destination:{latitude:12,longitude:75}});expect(result.data.results[0]).toMatchObject({distanceMetres:null,durationSeconds:null});
  });
});
