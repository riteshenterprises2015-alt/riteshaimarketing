import { describe, it, expect } from 'vitest';
import { env } from '../src/config';

describe('Environment validation', () => {
  it('loads env without crashing', () => {
    expect(env.NODE_ENV).toBeDefined();
    expect(env.PORT).toBeDefined();
  });

  it('has required secrets configured or defaults', () => {
    expect(env.JWT_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(env.REFRESH_TOKEN_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(env.ENCRYPTION_KEY.length).toBeGreaterThanOrEqual(32);
  });
});
