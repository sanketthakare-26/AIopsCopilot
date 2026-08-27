import crypto from 'crypto';
import { AnalyzerResult } from './webAnalyzer.js';
import { IncidentSeverity } from '../models/Incident.js';

export interface NormalizedError {
  error_type: string;
  error_category: 'runtime' | 'server' | 'client' | 'network' | 'dns' | 'ssl' | 'none' | 'unknown';
  severity: IncidentSeverity;
  error_message: string;
  error_signature: string;
}

export function normalizeErrorData(analyzerData: AnalyzerResult): NormalizedError {
  const { http_status, console_errors, network_errors, visible_errors, failure_reason } = analyzerData;

  let error_type = 'none';
  let error_category: NormalizedError['error_category'] = 'none';
  let severity: IncidentSeverity = 'low';
  let error_message = 'No errors detected during web analysis.';

  // 1. Navigation / Infrastructure failures
  if (failure_reason) {
    if (failure_reason.includes('DNS failure')) {
      error_type = 'dns_resolution_failure';
      error_category = 'dns';
      severity = 'high';
      error_message = failure_reason;
    } else if (failure_reason.includes('SSL/TLS')) {
      error_type = 'ssl_certificate_error';
      error_category = 'ssl';
      severity = 'high';
      error_message = failure_reason;
    } else if (failure_reason.includes('timed out')) {
      error_type = 'page_timeout';
      error_category = 'network';
      severity = 'medium';
      error_message = failure_reason;
    } else {
      error_type = 'navigation_failure';
      error_category = 'network';
      severity = 'medium';
      error_message = failure_reason;
    }
  } 
  // 2. HTTP Status Code Errors
  else if (http_status >= 500) {
    if (visible_errors.some(e => e.toLowerCase().includes('database'))) {
      error_type = 'database_timeout_or_error';
      error_category = 'server';
      severity = 'critical';
      error_message = `HTTP ${http_status}: Internal Server Error related to database connectivity.`;
    } else {
      error_type = 'http_server_error';
      error_category = 'server';
      severity = 'high';
      error_message = `HTTP ${http_status}: Internal Server Error returned by host.`;
    }
  } else if (http_status === 404) {
    error_type = 'http_not_found';
    error_category = 'client';
    severity = 'low';
    error_message = 'HTTP 404: Resource or page not found.';
  } else if (http_status >= 400) {
    error_type = 'http_client_error';
    error_category = 'client';
    severity = 'medium';
    error_message = `HTTP ${http_status}: Client request error.`;
  }
  // 3. Uncaught JavaScript Runtime Errors
  else if (console_errors.some(err => err.type === 'javascript_uncaught_error')) {
    const uncaught = console_errors.find(err => err.type === 'javascript_uncaught_error');
    error_type = 'javascript_runtime_error';
    error_category = 'runtime';
    severity = 'medium';
    error_message = uncaught ? uncaught.message : 'Uncaught JavaScript runtime exception in browser context.';
  }
  // 4. Console Errors or Failed API requests
  else if (network_errors.length > 0) {
    const topNetErr = network_errors[0];
    error_type = 'network_api_failure';
    error_category = 'network';
    severity = topNetErr.status >= 500 ? 'high' : 'medium';
    error_message = `Failed network request to ${topNetErr.url} [Status ${topNetErr.status}]`;
  } else if (console_errors.length > 0) {
    error_type = 'browser_console_error';
    error_category = 'runtime';
    severity = 'low';
    error_message = console_errors[0].message;
  }

  // Generate deterministic error signature
  const normalizedMsgPattern = error_message
    .toLowerCase()
    .replace(/https?:\/\/[^\s]+/g, '<URL>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<GUID>')
    .replace(/\b\d+\b/g, '<NUM>')
    .trim();

  const canonicalString = `${error_category}:${error_type}:${normalizedMsgPattern}`;
  const error_signature = crypto.createHash('sha256').update(canonicalString).digest('hex');

  return {
    error_type,
    error_category,
    severity,
    error_message,
    error_signature,
  };
}
