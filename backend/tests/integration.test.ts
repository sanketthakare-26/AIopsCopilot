import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { credentialService } from '../src/services/credentialService.js';

describe('Real Integration & Encrypted Credential Service', () => {
  beforeAll(async () => {
    const mongoURI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_ops_copilot_test';
    try {
      await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 2000 });
    } catch (_e) {
      console.warn('[Test DB] MongoDB not connected locally');
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  });

  it('encrypts, saves and retrieves credential status safely', () => {
    credentialService.saveCredential({
      service: 'openai',
      apiKey: 'sk-test-fake-key-1234567890',
    });

    const status = credentialService.getStatus('openai');
    expect(status.configured).toBe(true);
    expect(status.maskedKey).toContain('...7890');
    expect(status.maskedKey).not.toBe('sk-test-fake-key-1234567890');
  });

  it('GET /api/integrations/status returns masked integration status', async () => {
    const res = await request(app).get('/api/integrations/status');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.integrations).toBeDefined();
    expect(res.body.integrations.openai).toBeDefined();
    expect(res.body.integrations.github).toBeDefined();
  });

  it('POST /api/integrations/ai/test returns AI_PROVIDER_NOT_CONFIGURED if key is missing/unconfigured', async () => {
    const res = await request(app).post('/api/integrations/ai/test').send({
      provider: 'openai',
      apiKey: '',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('AI_PROVIDER_NOT_CONFIGURED');
  });

  it('POST /api/integrations/github/test returns GITHUB_NOT_CONFIGURED if token is missing/unconfigured', async () => {
    const res = await request(app).post('/api/integrations/github/test').send({
      githubToken: '',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('GITHUB_NOT_CONFIGURED');
  });
});
