import { describe, it, expect } from 'vitest';
import { normalizeErrorData } from '../src/services/errorNormalizer.js';
import { AnalyzerResult } from '../src/services/webAnalyzer.js';

describe('Stage 1E - Deterministic Error Normalization', () => {
  it('normalizes HTTP 500 server error', () => {
    const mockAnalyzer: AnalyzerResult = {
      url: 'https://test.com',
      final_url: 'https://test.com',
      http_status: 500,
      page_title: '500 Error',
      visible_text: 'Internal Server Error',
      error_detected: true,
      console_errors: [],
      network_errors: [],
      visible_errors: ['500 Internal Server Error'],
      screenshot_path: '',
      analysis_timestamp: '2026-08-27T00:00:00.000Z',
    };

    const normalized = normalizeErrorData(mockAnalyzer);
    expect(normalized.error_type).toBe('http_server_error');
    expect(normalized.error_category).toBe('server');
    expect(normalized.severity).toBe('high');
    expect(normalized.error_signature).toBeTypeOf('string');
    expect(normalized.error_signature.length).toBe(64); // SHA-256 length
  });

  it('normalizes HTTP 500 with Database error message to critical database error', () => {
    const mockAnalyzer: AnalyzerResult = {
      url: 'https://test.com',
      final_url: 'https://test.com',
      http_status: 500,
      page_title: 'Error',
      visible_text: 'Database connection failed',
      error_detected: true,
      console_errors: [],
      network_errors: [],
      visible_errors: ['Database Error'],
      screenshot_path: '',
      analysis_timestamp: '2026-08-27T00:00:00.000Z',
    };

    const normalized = normalizeErrorData(mockAnalyzer);
    expect(normalized.error_type).toBe('database_timeout_or_error');
    expect(normalized.severity).toBe('critical');
  });

  it('normalizes HTTP 404 resource not found', () => {
    const mockAnalyzer: AnalyzerResult = {
      url: 'https://test.com/missing',
      final_url: 'https://test.com/missing',
      http_status: 404,
      page_title: '404 Not Found',
      visible_text: 'Page missing',
      error_detected: true,
      console_errors: [],
      network_errors: [],
      visible_errors: ['404 Not Found'],
      screenshot_path: '',
      analysis_timestamp: '2026-08-27T00:00:00.000Z',
    };

    const normalized = normalizeErrorData(mockAnalyzer);
    expect(normalized.error_type).toBe('http_not_found');
    expect(normalized.error_category).toBe('client');
    expect(normalized.severity).toBe('low');
  });

  it('normalizes uncaught JavaScript runtime errors', () => {
    const mockAnalyzer: AnalyzerResult = {
      url: 'https://test.com',
      final_url: 'https://test.com',
      http_status: 200,
      page_title: 'App',
      visible_text: 'Dashboard',
      error_detected: true,
      console_errors: [
        {
          message: 'TypeError: Cannot read properties of undefined (reading "map")',
          type: 'javascript_uncaught_error',
          timestamp: '2026-08-27T00:00:00.000Z',
        },
      ],
      network_errors: [],
      visible_errors: [],
      screenshot_path: '',
      analysis_timestamp: '2026-08-27T00:00:00.000Z',
    };

    const normalized = normalizeErrorData(mockAnalyzer);
    expect(normalized.error_type).toBe('javascript_runtime_error');
    expect(normalized.error_category).toBe('runtime');
    expect(normalized.severity).toBe('medium');
    expect(normalized.error_message).toContain('TypeError');
  });

  it('produces identical error signatures for identical canonical errors', () => {
    const resultA = normalizeErrorData({
      url: 'https://site-a.com',
      final_url: 'https://site-a.com',
      http_status: 500,
      page_title: '',
      visible_text: '',
      error_detected: true,
      console_errors: [],
      network_errors: [],
      visible_errors: [],
      screenshot_path: '',
      analysis_timestamp: '2026-08-27T10:00:00.000Z',
    });

    const resultB = normalizeErrorData({
      url: 'https://site-b.org',
      final_url: 'https://site-b.org',
      http_status: 500,
      page_title: '',
      visible_text: '',
      error_detected: true,
      console_errors: [],
      network_errors: [],
      visible_errors: [],
      screenshot_path: '',
      analysis_timestamp: '2026-08-27T12:00:00.000Z',
    });

    expect(resultA.error_signature).toBe(resultB.error_signature);
  });
});
