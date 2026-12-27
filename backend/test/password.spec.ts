import { hashPassword, verifyPassword } from '../src/auth/password';
import { readConfig } from '../src/config';

describe('security primitives', () => {
  it('hashes passwords with independent salts and rejects an incorrect password', async () => {
    const a=await hashPassword('Synthetic-password-123');
    const b=await hashPassword('Synthetic-password-123');
    expect(a).not.toEqual(b);
    expect(await verifyPassword('Synthetic-password-123',a)).toBe(true);
    expect(await verifyPassword('incorrect',a)).toBe(false);
    expect(await verifyPassword('test','invalid')).toBe(false);
  });
  it('rejects superuser and password-bearing database URLs', () => {
    const env={ DATABASE_URL:'postgresql://root:secret@localhost/test',PGPASSFILE:'/tmp/none',CORS_ORIGINS:'http://localhost:5173',JWT_ACCESS_SECRET:'a'.repeat(32),JWT_REFRESH_SECRET:'b'.repeat(32) };
    expect(() => readConfig(env)).toThrow();
  });
});
