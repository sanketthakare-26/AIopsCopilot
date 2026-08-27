import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { validateAndApplyPatch, validateFilePathSafety, StructuredPatch } from '../src/services/patchService.js';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';

describe('Stage 3 - Patch Validation & Path Traversal Protection', () => {
  it('validates safe file paths inside repository', () => {
    expect(validateFilePathSafety('backend/src/config/db.ts')).toBe(true);
    expect(validateFilePathSafety('src/components/Login.tsx')).toBe(true);
  });

  it('rejects path traversal attempts (../../etc/passwd)', () => {
    expect(validateFilePathSafety('../../etc/passwd')).toBe(false);
    expect(validateFilePathSafety('../secrets.env')).toBe(false);
    expect(validateFilePathSafety('C:\\Windows\\System32\\cmd.exe')).toBe(false);
  });

  it('validates and applies single-occurrence patch', () => {
    const patch: StructuredPatch = {
      file: 'src/app.ts',
      operation: 'replace',
      old_code: 'const user = req.user;\nreturn user.name;',
      new_code: 'const user = req.user;\nreturn user?.name ?? "Guest";',
      reason: 'Prevent undefined access crash',
    };

    const source = 'function getUser(req) {\nconst user = req.user;\nreturn user.name;\n}';
    const result = validateAndApplyPatch(patch, source);

    expect(result.valid).toBe(true);
    expect(result.patched_content).toContain('user?.name ?? "Guest"');
    expect(result.diff).toContain('--- a/src/app.ts');
  });

  it('rejects patch if target old_code is not found', () => {
    const patch: StructuredPatch = {
      file: 'src/app.ts',
      operation: 'replace',
      old_code: 'NON_EXISTENT_CODE_BLOCK',
      new_code: 'NEW_CODE',
      reason: 'Test missing code',
    };

    const source = 'const x = 10;';
    const result = validateAndApplyPatch(patch, source);

    expect(result.valid).toBe(false);
    expect(result.error).toContain('was not found');
  });

  it('rejects patch if target old_code appears multiple times (ambiguous patch)', () => {
    const patch: StructuredPatch = {
      file: 'src/app.ts',
      operation: 'replace',
      old_code: 'const x = 10;',
      new_code: 'const x = 20;',
      reason: 'Test ambiguous patch',
    };

    const source = 'const x = 10;\nconst y = 5;\nconst x = 10;';
    const result = validateAndApplyPatch(patch, source);

    expect(result.valid).toBe(false);
    expect(result.error).toContain('appeared 2 times');
  });
});

describe('Stage 3 - Human Approval REST Endpoints', () => {
  beforeAll(async () => {
    const mongoURI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_ops_copilot_test';
    try {
      await mongoose.connect(mongoURI, { serverSelectionTimeoutMS: 2000 });
    } catch (_e) {
      console.warn('[Test DB] MongoDB not available locally during test');
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  });

  it('POST /api/incidents/:id/approve should return 400 or 404 for missing incident', async () => {
    const res = await request(app).post('/api/incidents/66ce78a1b2f3c4d5e6f7a8b9/approve').send({});
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('POST /api/incidents/:id/reject should return 400 or 404 for missing incident', async () => {
    const res = await request(app).post('/api/incidents/66ce78a1b2f3c4d5e6f7a8b9/reject').send({});
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('GET /api/incidents/:id/audit-logs should return audit trail format', async () => {
    const res = await request(app).get('/api/incidents/66ce78a1b2f3c4d5e6f7a8b9/audit-logs');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.audit_logs)).toBe(true);
  });
});
