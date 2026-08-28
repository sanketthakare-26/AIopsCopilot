import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { MonitoredProject } from '../src/models/MonitoredProject.js';
import { GitHubCredential } from '../src/models/GitHubCredential.js';
import { credentialService } from '../src/services/credentialService.js';

describe('Project-Scoped Integration Tests', () => {
  beforeAll(async () => {
    const mongoURI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_ops_copilot_test';
    try {
      await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 2000 });
    } catch (_e) {
      console.warn('[Test DB] MongoDB not available locally, skipping project DB connection');
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await MonitoredProject.deleteMany({ owner_id: 'default_owner' });
      await GitHubCredential.deleteMany({ owner_id: 'default_owner' });
      await mongoose.connection.close();
    }
  });

  it('should encrypt and decrypt GitHub credential correctly via service', () => {
    const testToken = 'ghp_mySuperSecretPersonalAccessToken12345';
    const encrypted = credentialService.encryptToken(testToken);
    expect(encrypted.encrypted_token).toBeDefined();
    expect(encrypted.iv).toBeDefined();
    expect(encrypted.auth_tag).toBeDefined();

    const decrypted = credentialService.decryptToken(
      encrypted.encrypted_token,
      encrypted.iv,
      encrypted.auth_tag
    );
    expect(decrypted).toBe(testToken);
  });

  if (mongoose.connection.readyState !== 0) {
    it('should create a GitHub credential via API and mask the token in response', async () => {
      const res = await request(app)
        .post('/api/credentials/github')
        .send({
          label: 'Test API PAT',
          github_username: 'test-user',
          token: 'ghp_someDummyTokenVal12345',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.credential.github_username).toBe('test-user');
      expect(res.body.credential.label).toBe('Test API PAT');
      expect(res.body.credential.encrypted_token).toBeUndefined();
      expect(res.body.credential.iv).toBeUndefined();
      expect(res.body.credential.auth_tag).toBeUndefined();
    });

    it('should prevent creating a project with SSRF loopback URL', async () => {
      // First get a credential ID
      const cred = await GitHubCredential.findOne({ owner_id: 'default_owner' });
      expect(cred).not.toBeNull();

      const res = await request(app)
        .post('/api/projects')
        .send({
          name: 'SSRF Attack Project',
          url: 'http://127.0.0.1:8500/secret',
          github_credential_id: cred!._id,
          repo_owner: 'attacker',
          repo_name: 'exploit',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toContain('SSRF_PROTECTION_BLOCKED');
    });

    it('should create and retrieve monitored projects correctly', async () => {
      const cred = await GitHubCredential.findOne({ owner_id: 'default_owner' });
      expect(cred).not.toBeNull();

      const res = await request(app)
        .post('/api/projects')
        .send({
          name: 'Project Alpha',
          url: 'https://alpha.acme.com',
          github_credential_id: cred!._id,
          repo_owner: 'acme-org',
          repo_name: 'alpha-web',
          default_branch: 'develop',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.project.name).toBe('Project Alpha');
      expect(res.body.project.url).toBe('https://alpha.acme.com');

      const listRes = await request(app).get('/api/projects');
      expect(listRes.status).toBe(200);
      expect(listRes.body.success).toBe(true);
      expect(listRes.body.projects.length).toBeGreaterThanOrEqual(1);
    });
  }
});
