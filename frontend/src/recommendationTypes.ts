export type Recommendation = {
 id:string;kind:'vehicle'|'boat'|'stock';name:string;rank?:number;originFacilityId:string|null
 department:{id:string|null;code:string|null}
 availability:{state:'fresh'|'stale'|'unknown';reportedStatus:string|null;reportedAt:string|null;availableQuantity:number|null;unitCode:string|null}
 suitability:{capabilityVerified:boolean;basis:string}
 route:{status:string;distanceMetres:number|null;durationSeconds:number|null};reasons:string[]
}
export type RecommendedSelection={incidentId:string;resource:Recommendation;maxAgeMinutes:number}
export function reportIsCurrent(selection:RecommendedSelection,now:number){
 const time=selection.resource.availability.reportedAt?Date.parse(selection.resource.availability.reportedAt):NaN
 return selection.resource.availability.state==='fresh' && selection.resource.availability.reportedStatus==='available' && Number.isFinite(time) && time<=now && now-time<=selection.maxAgeMinutes*60000
}
