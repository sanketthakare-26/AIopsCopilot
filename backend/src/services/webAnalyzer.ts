import { chromium, BrowserContext, Page } from 'playwright';
import path from 'path';
import fs from 'fs';

export interface AnalyzerResult {
  url: string;
  final_url: string;
  http_status: number;
  page_title: string;
  visible_text: string;
  error_detected: boolean;
  console_errors: Array<{ message: string; type: string; location?: string; timestamp: string }>;
  network_errors: Array<{ url: string; status: number; statusText?: string; method?: string; errorText?: string }>;
  visible_errors: string[];
  screenshot_path: string;
  analysis_timestamp: string;
  failure_reason?: string;
}

export async function runWebAnalyzer(
  targetUrl: string,
  incidentId: string
): Promise<AnalyzerResult> {
  const timestamp = new Date().toISOString();
  const consoleErrors: AnalyzerResult['console_errors'] = [];
  const networkErrors: AnalyzerResult['network_errors'] = [];
  const visibleErrors: string[] = [];
  
  let httpStatus = 0;
  let finalUrl = targetUrl;
  let pageTitle = '';
  let visibleText = '';
  let screenshotPath = '';
  let failureReason: string | undefined;

  // Prepare screenshot output directory
  const uploadsDir = path.join(process.cwd(), 'uploads', 'screenshots');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const screenshotFileName = `incident_${incidentId}_${Date.now()}.png`;
  const absoluteScreenshotPath = path.join(uploadsDir, screenshotFileName);
  const relativeScreenshotPath = `uploads/screenshots/${screenshotFileName}`;

  let context: BrowserContext | null = null;
  let page: Page | null = null;

  try {
    const browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    context = await browser.newContext({
      ignoreHTTPSErrors: true, // Gracefully inspect sites with invalid SSL
      viewport: { width: 1280, height: 720 },
      userAgent: 'AIOpsCopilot-WebAnalyzer/1.0',
    });

    page = await context.newPage();
    const timeoutMs = parseInt(process.env.ANALYZER_TIMEOUT_MS || '15000', 10);
    page.setDefaultNavigationTimeout(timeoutMs);
    page.setDefaultTimeout(timeoutMs);

    // Listen for browser console messages
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push({
          message: msg.text(),
          type: 'console_error',
          location: msg.location().url ? `${msg.location().url}:${msg.location().lineNumber}` : undefined,
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Listen for unhandled page errors (e.g. JS runtime exceptions)
    page.on('pageerror', (error) => {
      consoleErrors.push({
        message: error.message || error.toString(),
        type: 'javascript_uncaught_error',
        timestamp: new Date().toISOString(),
      });
    });

    // Listen for failed network responses (4xx, 5xx, or failed fetches)
    page.on('response', (response) => {
      const status = response.status();
      if (status >= 400) {
        networkErrors.push({
          url: response.url(),
          status,
          statusText: response.statusText(),
          method: response.request().method(),
        });
      }
    });

    // Listen for failed requests (DNS, connection reset, net::ERR_*)
    page.on('requestfailed', (request) => {
      const failure = request.failure();
      networkErrors.push({
        url: request.url(),
        status: 0,
        method: request.method(),
        errorText: failure ? failure.errorText : 'Network request failed',
      });
    });

    // Navigate to target URL
    const mainResponse = await page.goto(targetUrl, { waitUntil: 'domcontentloaded' }).catch((err) => {
      failureReason = err.message || 'Navigation failed';
      return null;
    });

    if (mainResponse) {
      httpStatus = mainResponse.status();
      finalUrl = page.url();
    } else if (failureReason && failureReason.includes('net::ERR_NAME_NOT_RESOLVED')) {
      httpStatus = 0;
      failureReason = 'DNS failure: Hostname could not be resolved.';
    } else if (failureReason && failureReason.includes('net::ERR_CERT')) {
      httpStatus = 0;
      failureReason = 'SSL/TLS Certificate validation error.';
    } else if (failureReason && failureReason.includes('Timeout')) {
      httpStatus = 408;
      failureReason = `Page navigation timed out after ${timeoutMs}ms.`;
    }

    // Extract DOM information if page was rendered
    try {
      pageTitle = await page.title();
    } catch (_e) {
      pageTitle = '';
    }

    try {
      const bodyText = await page.innerText('body');
      visibleText = bodyText ? bodyText.substring(0, 2000) : '';

      // Simple heuristic for visible page error messages
      const errorKeywords = ['500 Internal Server Error', '404 Not Found', 'Database Error', 'Service Unavailable', 'Unhandled Exception', 'Application Error'];
      for (const keyword of errorKeywords) {
        if (visibleText.toLowerCase().includes(keyword.toLowerCase())) {
          visibleErrors.push(keyword);
        }
      }
    } catch (_e) {
      visibleText = '';
    }

    // Take screenshot if possible
    try {
      await page.screenshot({ path: absoluteScreenshotPath, fullPage: false });
      screenshotPath = relativeScreenshotPath;
    } catch (_e) {
      screenshotPath = '';
    }
  } catch (err: any) {
    console.error(`[WebAnalyzer] Unexpected browser error: ${err.message}`);
    failureReason = failureReason || err.message || 'Browser automation failed';
  } finally {
    if (context) {
      await context.browser()?.close().catch(() => {});
    }
  }

  const errorDetected =
    httpStatus >= 400 ||
    httpStatus === 0 ||
    consoleErrors.length > 0 ||
    networkErrors.length > 0 ||
    visibleErrors.length > 0 ||
    Boolean(failureReason);

  return {
    url: targetUrl,
    final_url: finalUrl,
    http_status: httpStatus,
    page_title: pageTitle,
    visible_text: visibleText,
    error_detected: errorDetected,
    console_errors: consoleErrors,
    network_errors: networkErrors,
    visible_errors: visibleErrors,
    screenshot_path: screenshotPath,
    analysis_timestamp: timestamp,
    failure_reason: failureReason,
  };
}
