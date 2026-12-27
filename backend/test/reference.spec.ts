import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NearbyQuery, ListQuery } from '../src/reference/reference.dto';

describe('request validation', () => {
  it('rejects invalid spatial coordinates and radius', async () => {
    const q=plainToInstance(NearbyQuery,{latitude:91,longitude:1,radiusMeters:50001});
    expect((await validate(q)).length).toBeGreaterThanOrEqual(2);
  });
  it('bounds pagination',async()=>{
    const q=plainToInstance(ListQuery,{page:0,limit:101});
    expect((await validate(q)).length).toBe(2);
  });
});
