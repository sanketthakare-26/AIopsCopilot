import { describe, it, expect } from 'vitest';
import { validateUrlInput } from '../src/middleware/urlValidator.js';

function mockReqRes(body: any) {
  const req = { body } as any;
  let statusCall: number | null = null;
  let jsonCall: any = null;
  let nextCalled = false;

  const res = {
    status: (code: number) => {
      statusCall = code;
      return res;
    },
    json: (data: any) => {
      jsonCall = data;
      return res;
    },
  } as any;

  const next = () => {
    nextCalled = true;
  };

  return { req, res, next, getStatus: () => statusCall, getJson: () => jsonCall, isNextCalled: () => nextCalled };
}

describe('Stage 1C / 1J - URL Validator Middleware', () => {
  it('rejects missing or empty URL', () => {
    const { req, res, next, getStatus, getJson, isNextCalled } = mockReqRes({});
    validateUrlInput(req, res, next);
    expect(isNextCalled()).toBe(false);
    expect(getStatus()).toBe(400);
    expect(getJson().success).toBe(false);
  });

  it('rejects malformed URLs', () => {
    const { req, res, next, getStatus, getJson, isNextCalled } = mockReqRes({ url: 'not-a-valid-url' });
    validateUrlInput(req, res, next);
    expect(isNextCalled()).toBe(false);
    expect(getStatus()).toBe(400);
    expect(getJson().error).toContain('Malformed URL');
  });

  it('rejects unsupported protocols (ftp, file, javascript)', () => {
    const { req, res, next, getStatus, getJson } = mockReqRes({ url: 'ftp://files.example.com/test' });
    validateUrlInput(req, res, next);
    expect(getStatus()).toBe(400);
    expect(getJson().error).toContain('Unsupported protocol');
  });

  it('accepts valid HTTP URLs', () => {
    const { req, res, next, isNextCalled } = mockReqRes({ url: 'http://example.com' });
    validateUrlInput(req, res, next);
    expect(isNextCalled()).toBe(true);
    expect(req.body.url).toBe('http://example.com');
  });

  it('accepts valid HTTPS URLs', () => {
    const { req, res, next, isNextCalled } = mockReqRes({ url: 'https://example.com/api/test?query=1' });
    validateUrlInput(req, res, next);
    expect(isNextCalled()).toBe(true);
    expect(req.body.url).toBe('https://example.com/api/test?query=1');
  });
});
