import request from 'supertest';
import app from '../src/app.js';

describe('RBAC', () => {
  it('viewer cannot patch session code', async () => {
    const res = await request(app).patch('/api/sessions/123').send({ baseCode: 'x' });
    expect([401, 403, 404]).toContain(res.status);
  });
});
