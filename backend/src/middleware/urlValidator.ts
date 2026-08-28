import { Request, Response, NextFunction } from 'express';

/**
 * Validates a URL string for protocol correctness and SSRF safety.
 * Returns an error message string if invalid, or null if valid.
 * Can be used in any context (middleware or controller).
 */
export function validateUrl(url: string): string | null {
  if (!url || typeof url !== 'string' || url.trim() === '') {
    return 'Invalid input: URL cannot be empty.';
  }

  const trimmedUrl = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch (_e) {
    return 'Malformed URL: Please provide a valid, well-formed URL.';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return `Unsupported protocol: "${parsed.protocol}". Only "http:" and "https:" URLs are supported.`;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length === 0) {
    return 'Invalid URL: Hostname missing.';
  }

  const allowInternal = process.env.ALLOW_INTERNAL_URLS === 'true';
  if (!allowInternal) {
    const isLoopback =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1';
    const isCloudMetadata =
      hostname === '169.254.169.254' || hostname.includes('metadata.google');
    const isPrivateIp =
      hostname.startsWith('10.') ||
      hostname.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname);

    if (isLoopback || isCloudMetadata || isPrivateIp) {
      return `SSRF_PROTECTION_BLOCKED: Access to private/internal network target '${hostname}' is forbidden.`;
    }
  }

  return null; // valid
}

/**
 * Express middleware wrapper around validateUrl.
 */
export function validateUrlInput(req: Request, res: Response, next: NextFunction): void {
  const { url } = req.body;
  const error = validateUrl(url);
  if (error) {
    res.status(400).json({ success: false, error });
    return;
  }
  req.body.url = (url as string).trim();
  next();
}
