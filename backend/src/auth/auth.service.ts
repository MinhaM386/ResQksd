import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomUUID } from 'node:crypto';
import { Database } from '../database';
import { readConfig } from '../config';
import { hashPassword, verifyPassword } from './password';
import { LoginDto, RegisterDto, StaffDto } from './auth.dto';

type Claims = { sub: string; sid: string; typ: 'access' | 'refresh' };
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const DUMMY_HASH = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

@Injectable()
export class AuthService {
  private readonly config = readConfig();
  constructor(private readonly db: Database, private readonly jwt: JwtService) {}

  async register(input: RegisterDto, role = 'CITIZEN', departmentId?:string, provisionedBy?:string): Promise<{ id: string }> {
    const hash = await hashPassword(input.password);
    try {
      return await this.db.transaction(async client => {
        const r = await client.query<{user_id: string}>(`INSERT INTO iam.user_account(email,display_name) VALUES ($1,$2) RETURNING user_id`, [input.email.trim(), input.displayName.trim()]);
        const id = r.rows[0].user_id;
        await client.query('INSERT INTO iam.local_credential(user_id,password_hash) VALUES ($1,$2)', [id,hash]);
        const membership = await client.query('INSERT INTO iam.user_role(user_id,role_id) SELECT $1,role_id FROM ref.role WHERE code=$2', [id,role]);
        if (membership.rowCount !== 1) throw new Error('Configured role not found');
        if (departmentId) {
          const expected:Record<string,string>={FIRE_RESCUE:'FIRE_RESCUE',POLICE:'POLICE',HEALTH:'HEALTH',LOCAL_AUTHORITY:'LOCAL_AUTHORITY'};
          const dep=await client.query('INSERT INTO iam.user_department(user_id,department_id) SELECT $1,department_id FROM ref.department WHERE department_id=$2 AND ($3::text IS NULL OR code=$3)',[id,departmentId,expected[role]??null]);
          if (dep.rowCount!==1) throw new BadRequestException('Department does not match staff role');
        }
        if (provisionedBy) await client.query("INSERT INTO audit.event(actor_user_id,action,entity_type,entity_id,after_data) VALUES($1,'staff.provisioned','iam.user_account',$2,$3::jsonb)",[provisionedBy,id,JSON.stringify({role,departmentId:departmentId??null})]);
        return { id };
      });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('Account could not be created');
      throw e;
    }
  }
  async createStaff(dto: StaffDto, provisionedBy:string): Promise<{id: string}> {
    if (['FIRE_RESCUE','POLICE','HEALTH','LOCAL_AUTHORITY'].includes(dto.role) && !dto.departmentId) throw new BadRequestException('Department is required for this staff role');
    return this.register(dto, dto.role, dto.departmentId, provisionedBy);
  }

  async login(input: LoginDto): Promise<{accessToken:string;refreshToken:string}> {
    const result = await this.db.query<{user_id:string; password_hash:string; active:boolean}>(
      'SELECT u.user_id,u.active,c.password_hash FROM iam.user_account u JOIN iam.local_credential c USING(user_id) WHERE u.email=$1', [input.email.trim()]);
    const user = result.rows[0];
    const valid = await verifyPassword(input.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !user.active || !valid) throw new UnauthorizedException('Invalid credentials');
    return this.issue(user.user_id);
  }
  private tokens(userId: string, sessionId: string): {accessToken:string;refreshToken:string} {
    return {
      accessToken: this.jwt.sign({sub:userId,sid:sessionId,typ:'access'}, {secret:this.config.JWT_ACCESS_SECRET,expiresIn:'15m'}),
      refreshToken: this.jwt.sign({sub:userId,sid:sessionId,typ:'refresh'}, {secret:this.config.JWT_REFRESH_SECRET,expiresIn:'7d'}),
    };
  }
  async issue(userId: string): Promise<{accessToken:string;refreshToken:string}> {
    const session = randomUUID(); const tokens = this.tokens(userId,session);
    await this.db.query(`INSERT INTO iam.refresh_session(session_id,user_id,token_hash,expires_at)
      VALUES ($1,$2,$3,now()+interval '7 days')`,[session,userId,digest(tokens.refreshToken)]);
    return tokens;
  }
  private verify(token:string, type:'access'|'refresh'): Claims {
    try {
      const c = this.jwt.verify<Claims>(token,{secret:type==='access'?this.config.JWT_ACCESS_SECRET:this.config.JWT_REFRESH_SECRET,algorithms:['HS256']});
      if (c.typ !== type || !c.sub || !c.sid) throw new Error('Invalid claims');
      return c;
    } catch { throw new UnauthorizedException('Invalid or expired token'); }
  }
  async refresh(token: string): Promise<{accessToken:string;refreshToken:string}> {
    const c=this.verify(token,'refresh');
    return this.db.transaction(async client => {
      const current = await client.query(`SELECT s.session_id FROM iam.refresh_session s JOIN iam.user_account u USING(user_id)
        WHERE s.session_id=$1 AND s.user_id=$2 AND s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.active FOR UPDATE OF s`,[c.sid,c.sub,digest(token)]);
      if (!current.rowCount) throw new UnauthorizedException('Invalid or expired token');
      await client.query('UPDATE iam.refresh_session SET revoked_at=now() WHERE session_id=$1',[c.sid]);
      const sid=randomUUID(), tokens=this.tokens(c.sub,sid);
      await client.query("INSERT INTO iam.refresh_session(session_id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[sid,c.sub,digest(tokens.refreshToken)]);
      return tokens;
    });
  }
  async authenticate(token:string): Promise<{id:string;roles:string[]}> {
    const c=this.verify(token,'access');
    const result=await this.db.query<{user_id:string;roles:string[]}>(`SELECT u.user_id,COALESCE(array_agg(r.code) FILTER (WHERE r.code IS NOT NULL),'{}') AS roles
      FROM iam.user_account u JOIN iam.refresh_session s ON s.user_id=u.user_id AND s.session_id=$2
      LEFT JOIN iam.user_role ur ON ur.user_id=u.user_id AND ur.valid_from<=now() AND (ur.valid_until IS NULL OR ur.valid_until>now())
      LEFT JOIN ref.role r ON r.role_id=ur.role_id WHERE u.user_id=$1 AND u.active AND s.revoked_at IS NULL AND s.expires_at>now() GROUP BY u.user_id`,[c.sub,c.sid]);
    if (!result.rows[0]) throw new UnauthorizedException('Session is no longer active');
    return {id:result.rows[0].user_id,roles:result.rows[0].roles};
  }
  async logout(token:string): Promise<void> {
    const c=this.verify(token,'refresh');
    await this.db.query('UPDATE iam.refresh_session SET revoked_at=now() WHERE session_id=$1 AND user_id=$2 AND token_hash=$3 AND revoked_at IS NULL',[c.sid,c.sub,digest(token)]);
  }
}
