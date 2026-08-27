import { Request, Response, NextFunction } from 'express';

export function validateUrlInput(req: Request, res: Response, next: NextFunction): void {
  const { url } = req.body;

  if (!url || typeof url !== 'string' || url.trim() === '') {
    res.status(400).json({
      success: false,
      error: 'Invalid input: "url" field is required and cannot be empty.',
    });
    return;
  }

  const trimmedUrl = url.trim();

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch (_e) {
    res.status(400).json({
      success: false,
      error: 'Malformed URL: Please provide a valid, well-formed URL.',
    });
    return;
  }

  // 1. Protocol validation: Only allow HTTP and HTTPS
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    res.status(400).json({
      success: false,
      error: `Unsupported protocol: "${parsed.protocol}". Only "http:" and "https:" URLs are supported.`,
    });
    return;
  }

  // 2. Hostname validation
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length === 0) {
    res.status(400).json({
      success: false,
      error: 'Invalid URL: Hostname missing.',
    });
    return;
  }

  // 3. SSRF Protection: Block internal networks, cloud metadata, and loopback endpoints
  const allowInternal = process.env.ALLOW_INTERNAL_URLS === 'true';

  if (!allowInternal) {
    const isLoopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '::1';
    const isCloudMetadata = hostname === '169.254.169.254' || hostname.includes('metadata.google');
    
    // Check private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
    const isPrivateIp =
      hostname.startsWith('10.') ||
      hostname.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname);

    if (isLoopback || isCloudMetadata || isPrivateIp) {
      res.status(403).json({
        success: false,
        error: `SSRF_PROTECTION_BLOCKED: Access to private/internal network target '${hostname}' is forbidden for security.`,
      });
      return;
    }
  }

  req.body.url = trimmedUrl;
  next();
}
