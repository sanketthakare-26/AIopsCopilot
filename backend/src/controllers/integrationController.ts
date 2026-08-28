import { Request, Response, NextFunction } from 'express';
import { credentialService } from '../services/credentialService.js';

/**
 * POST /api/integrations/credentials
 * Saves encrypted API credentials server-side
 */
export async function saveCredentials(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { service, apiKey, githubToken, githubOwner, githubRepo, githubBranch } = req.body;

    if (!service || !['openai', 'gemini', 'github'].includes(service)) {
      res.status(400).json({ success: false, error: 'Invalid service. Must be "openai", "gemini", or "github".' });
      return;
    }

    credentialService.saveCredential({
      service,
      apiKey,
      githubToken,
      githubOwner,
      githubRepo,
      githubBranch,
    });

    res.status(200).json({
      success: true,
      message: `Credentials for '${service}' saved securely.`,
      status: credentialService.getStatus(service),
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/integrations/status
 * Returns safe masked configuration status for all integrations
 */
export async function getIntegrationStatuses(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({
      success: true,
      execution_mode: process.env.EXECUTION_MODE || 'real',
      integrations: {
        openai: credentialService.getStatus('openai'),
        gemini: credentialService.getStatus('gemini'),
        github: credentialService.getStatus('github'),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/integrations/ai/test
 * Makes a REAL API ping to OpenAI or Gemini provider.
 * Never returns fake success: true.
 */
export async function testAIConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const provider = req.body.provider || process.env.LLM_PROVIDER || 'openai';
    const providedKey = req.body.apiKey;

    const cred = credentialService.getCredential(provider as any) || {};
    const apiKey = req.body.apiKey !== undefined ? req.body.apiKey : (cred.apiKey || (provider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY));

    if (!apiKey || apiKey.trim() === '' || apiKey.startsWith('mock_')) {
      credentialService.setLastTested(provider as any, false);
      res.status(400).json({
        success: false,
        provider,
        error: `AI_PROVIDER_NOT_CONFIGURED: No valid API key provided for '${provider}'.`,
      });
      return;
    }

    if (provider === 'openai') {
      const response = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });

      if (response.ok) {
        const data = (await response.json()) as any;
        const hasGpt4 = data.data?.some((m: any) => m.id.includes('gpt-4'));
        credentialService.setLastTested('openai', true);
        res.status(200).json({
          success: true,
          provider: 'openai',
          model: hasGpt4 ? 'gpt-4o-mini' : 'gpt-3.5-turbo',
          message: 'Connection successful. OpenAI API authenticated.',
        });
        return;
      } else {
        const errText = await response.text();
        credentialService.setLastTested('openai', false);
        res.status(401).json({
          success: false,
          provider: 'openai',
          error: `Authentication failed (HTTP ${response.status}): ${errText.substring(0, 150)}`,
        });
        return;
      }
    } else if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
      const response = await fetch(endpoint);

      if (response.ok) {
        credentialService.setLastTested('gemini', true);
        res.status(200).json({
          success: true,
          provider: 'gemini',
          model: 'gemini-1.5-flash',
          message: 'Connection successful. Google Gemini API authenticated.',
        });
        return;
      } else {
        const errText = await response.text();
        credentialService.setLastTested('gemini', false);
        res.status(401).json({
          success: false,
          provider: 'gemini',
          error: `Authentication failed (HTTP ${response.status}): ${errText.substring(0, 150)}`,
        });
        return;
      }
    } else {
      res.status(400).json({ success: false, provider, error: `Unsupported AI provider '${provider}'.` });
    }
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: `AI Provider connection exception: ${error.message}`,
    });
  }
}

/**
 * POST /api/integrations/github/test
 * Makes a REAL GitHub REST API call to verify token, user, repo existence, and permissions.
 * Never returns fake success: true.
 */
export async function testGitHubConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cred = credentialService.getCredential('github') || {};
    const token = req.body.githubToken !== undefined ? req.body.githubToken : (cred.githubToken || process.env.GITHUB_TOKEN);
    const owner = req.body.githubOwner || cred.githubOwner || process.env.GITHUB_OWNER || 'devops-team';
    const repo = req.body.githubRepo || cred.githubRepo || process.env.GITHUB_REPOSITORY || 'ai-ops-copilot';

    if (!token || token.trim() === '' || token === 'mock_token') {
      credentialService.setLastTested('github', false);
      res.status(400).json({
        success: false,
        error: 'GITHUB_NOT_CONFIGURED: GitHub Personal Access Token is unconfigured or invalid.',
      });
      return;
    }

    // 1. Verify user authentication
    const userRes = await fetch('https://api.github.com/user', {
      headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github.v3+json' },
    });

    if (!userRes.ok) {
      credentialService.setLastTested('github', false);
      res.status(401).json({
        success: false,
        error: `GITHUB_AUTHENTICATION_FAILED: GitHub token rejected (HTTP ${userRes.status}).`,
      });
      return;
    }

    const userData = (await userRes.json()) as any;

    // 2. Verify repository existence & permissions
    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github.v3+json' },
    });

    if (!repoRes.ok) {
      credentialService.setLastTested('github', false);
      res.status(404).json({
        success: false,
        username: userData.login,
        error: `GITHUB_REPOSITORY_NOT_FOUND: Repository '${owner}/${repo}' was not found or inaccessible.`,
      });
      return;
    }

    const repoData = (await repoRes.json()) as any;
    const permissions = repoData.permissions || { push: false, pull: true };

    if (!permissions.push) {
      credentialService.setLastTested('github', false);
      res.status(403).json({
        success: false,
        username: userData.login,
        repository: `${owner}/${repo}`,
        error: `GITHUB_PERMISSION_DENIED: Token user '${userData.login}' lacks push/write permissions on repository '${owner}/${repo}'.`,
      });
      return;
    }

    credentialService.setLastTested('github', true);
    res.status(200).json({
      success: true,
      username: userData.login,
      repository: `${owner}/${repo}`,
      defaultBranch: repoData.default_branch,
      permissions,
      message: 'GitHub repository access and push permissions verified successfully.',
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: `GitHub connection exception: ${error.message}`,
    });
  }
}
