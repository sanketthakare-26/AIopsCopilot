import dotenv from 'dotenv';
import { credentialService } from './credentialService.js';

dotenv.config();

export interface GitHubRepoConfig {
  owner: string;
  repo: string;
  defaultBranch: string;
}

export interface GitHubPRResult {
  branch: string;
  commitSha: string;
  prNumber: number;
  prUrl: string;
  status: 'open' | 'merged' | 'closed';
  isMock: boolean;
}

export class GitHubService {
  private executionMode: string;

  constructor() {
    this.executionMode = (process.env.EXECUTION_MODE || 'real').toLowerCase();
  }

  private getEffectiveToken(explicitToken?: string): string {
    if (explicitToken && explicitToken.trim() !== '') return explicitToken;
    const cred = credentialService.getCredential('github') || {};
    return cred.githubToken || process.env.GITHUB_TOKEN || '';
  }

  public isMockMode(explicitToken?: string): boolean {
    const token = this.getEffectiveToken(explicitToken);
    return this.executionMode === 'mock' || !token || token === 'mock_token';
  }

  /**
   * Retrieves content of a file from target repository branch
   */
  async getFileContent(config: GitHubRepoConfig, filePath: string, explicitToken?: string): Promise<string> {
    const token = this.getEffectiveToken(explicitToken);

    // 1. Production Mode Safety Check: Throw explicit error if token is missing
    if (!token || token.trim() === '' || token === 'mock_token') {
      if (this.executionMode === 'mock') {
        return this._getMockFileContent(filePath);
      }
      throw new Error(`GITHUB_NOT_CONFIGURED: Unable to fetch '${filePath}'. GitHub Personal Access Token is unconfigured or invalid.`);
    }

    const url = `https://api.github.com/repos/${config.owner}/${config.repo}/contents/${filePath}?ref=${config.defaultBranch}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `token ${token}`,
        Accept: 'application/vnd.github.v3.raw',
      },
    });

    if (res.status === 404) {
      throw new Error(`SOURCE_FILE_NOT_FOUND: Target file '${filePath}' was not found in repository '${config.owner}/${config.repo}' (branch '${config.defaultBranch}').`);
    }

    if (!res.ok) {
      throw new Error(`GITHUB_AUTHENTICATION_FAILED: GitHub API error HTTP ${res.status} fetching '${filePath}'.`);
    }

    return await res.text();
  }

  /**
   * Creates feature branch, applies commit, and opens Pull Request on GitHub
   */
  async executeFixPullRequest(
    config: GitHubRepoConfig,
    incidentId: string,
    filePath: string,
    patchedContent: string,
    commitMessage: string,
    explicitToken?: string
  ): Promise<GitHubPRResult> {
    const token = this.getEffectiveToken(explicitToken);
    const branchName = `ai-ops/fix-${incidentId.substring(0, 8)}`;

    if (!token || token.trim() === '' || token === 'mock_token') {
      if (this.executionMode === 'mock') {
        const mockPrNumber = Math.floor(Math.random() * 900) + 100;
        return {
          branch: branchName,
          commitSha: `mock_sha_${Date.now().toString(16)}`,
          prNumber: mockPrNumber,
          prUrl: `https://github.com/${config.owner}/${config.repo}/pull/${mockPrNumber}`,
          status: 'open',
          isMock: true,
        };
      }
      throw new Error('GITHUB_NOT_CONFIGURED: Cannot execute remediation. GitHub Personal Access Token is unconfigured.');
    }

    // 1. Get base branch commit SHA
    const refUrl = `https://api.github.com/repos/${config.owner}/${config.repo}/git/ref/heads/${config.defaultBranch}`;
    const refRes = await fetch(refUrl, {
      headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github.v3+json' },
    });
    if (!refRes.ok) {
      throw new Error(`GITHUB_REPOSITORY_NOT_FOUND: Base branch '${config.defaultBranch}' not found on repository '${config.owner}/${config.repo}'.`);
    }
    const refData = (await refRes.json()) as any;
    const baseSha = refData.object.sha;

    // 2. Create feature branch (Handle branch existence idempotently)
    const createRefUrl = `https://api.github.com/repos/${config.owner}/${config.repo}/git/refs`;
    const createRefRes = await fetch(createRefUrl, {
      method: 'POST',
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: `refs/heads/${branchName}`, sha: baseSha }),
    });

    if (!createRefRes.ok && createRefRes.status !== 422) {
      throw new Error(`GITHUB_PERMISSION_DENIED: Failed to create feature branch '${branchName}' (HTTP ${createRefRes.status}).`);
    }

    // 3. Update file content
    const fileUrl = `https://api.github.com/repos/${config.owner}/${config.repo}/contents/${filePath}`;
    const getFileRes = await fetch(`${fileUrl}?ref=${branchName}`, {
      headers: { Authorization: `token ${token}` },
    });
    const fileData = getFileRes.ok ? ((await getFileRes.json()) as any) : {};

    const updateRes = await fetch(fileUrl, {
      method: 'PUT',
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: commitMessage,
        content: Buffer.from(patchedContent).toString('base64'),
        sha: fileData.sha,
        branch: branchName,
      }),
    });

    if (!updateRes.ok) {
      const errText = await updateRes.text();
      throw new Error(`GITHUB_COMMIT_FAILED: Failed to commit change to '${filePath}' (HTTP ${updateRes.status}): ${errText.substring(0, 100)}`);
    }

    const updateData = (await updateRes.json()) as any;

    // 4. Create Pull Request
    const prUrl = `https://api.github.com/repos/${config.owner}/${config.repo}/pulls`;
    const prRes = await fetch(prUrl, {
      method: 'POST',
      headers: { Authorization: `token ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `[AI Ops Copilot] ${commitMessage}`,
        head: branchName,
        base: config.defaultBranch,
        body: `Automated Incident Remediation PR for incident ${incidentId}.\n\n- **Target File**: \`${filePath}\`\n- **Status**: Pending CI deployment & verification.`,
      }),
    });

    if (!prRes.ok && prRes.status !== 422) { // 422 means PR already exists
      const errText = await prRes.text();
      throw new Error(`GITHUB_PR_FAILED: Failed to create Pull Request (HTTP ${prRes.status}): ${errText.substring(0, 100)}`);
    }

    const prData = prRes.ok ? ((await prRes.json()) as any) : {};

    return {
      branch: branchName,
      commitSha: updateData.commit?.sha || baseSha,
      prNumber: prData.number || 1,
      prUrl: prData.html_url || `https://github.com/${config.owner}/${config.repo}/pulls`,
      status: 'open',
      isMock: false,
    };
  }

  private _getMockFileContent(filePath: string): string {
    if (filePath.includes('db.ts')) {
      return `import mongoose from 'mongoose';\n\nexport const connectDB = async () => {\n  const mongoURI = process.env.MONGODB_URI;\n  await mongoose.connect(mongoURI);\n};\n`;
    }
    return `// Source file content for ${filePath}\nexport function handleRequest(req, res) {\n  const user = req.user;\n  return user.name;\n}\n`;
  }
}

export const githubService = new GitHubService();
