import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';

describe('Stage 1G - REST API Endpoints', () => {
  beforeAll(async () => {
    // Attempt local test db connection if available
    const mongoURI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_ops_copilot_test';
    try {
      await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 2000 });
    } catch (_e) {
      console.warn('[Test DB] MongoDB not available locally, skipping real DB persistence for API test');
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  });

  it('GET /api/health should return operational health status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.stage).toBeGreaterThanOrEqual(1);
  });

  it('POST /api/alerts should reject missing URL with 400', async () => {
    const res = await request(app).post('/api/alerts').send({});
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('POST /api/alerts should reject invalid URL scheme with 400', async () => {
    const res = await request(app).post('/api/alerts').send({ url: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('GET /api/incidents should return paginated list format', async () => {
    const res = await request(app).get('/api/incidents');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.incidents)).toBe(true);
    expect(res.body.pagination).toBeDefined();
  });

  it('GET /api/incidents/:id with invalid format should return 400 or 404', async () => {
    const res = await request(app).get('/api/incidents/invalid-id-format');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.success).toBe(false);
  });
});
