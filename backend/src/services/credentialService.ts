import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface CredentialPayload {
  service: 'openai' | 'gemini' | 'github';
  apiKey?: string;
  githubToken?: string;
  githubOwner?: string;
  githubRepo?: string;
  githubBranch?: string;
}

export interface CredentialStatus {
  service: string;
  configured: boolean;
  maskedKey?: string;
  lastTestedAt?: string;
  details?: Record<string, any>;
}

// Master encryption key derived from ENCRYPTION_SECRET env var or fallback stable secret
const ENCRYPTION_SECRET = process.env.ENCRYPTION_SECRET || 'ai-ops-copilot-secure-encryption-key-32bytes!';
const ALGORITHM = 'aes-256-gcm';

function getDerivedKey(): Buffer {
  return crypto.scryptSync(ENCRYPTION_SECRET, 'ai_ops_salt_2026', 32);
}

const DATA_DIR = path.join(process.cwd(), 'data');
const CREDENTIALS_FILE = path.join(DATA_DIR, 'credentials.enc');

export class CredentialService {
  private memoryStore: Map<string, any> = new Map();

  constructor() {
    this.loadFromDisk();
  }

  private ensureDirectory(): void {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(CREDENTIALS_FILE)) {
        const encryptedData = fs.readFileSync(CREDENTIALS_FILE, 'utf-8');
        const [ivHex, authTagHex, cipherTextHex] = encryptedData.split(':');
        
        if (ivHex && authTagHex && cipherTextHex) {
          const iv = Buffer.from(ivHex, 'hex');
          const authTag = Buffer.from(authTagHex, 'hex');
          const decipher = crypto.createDecipheriv(ALGORITHM, getDerivedKey(), iv);
          decipher.setAuthTag(authTag);
          
          let decrypted = decipher.update(cipherTextHex, 'hex', 'utf8');
          decrypted += decipher.final('utf8');
          
          const parsed = JSON.parse(decrypted);
          Object.entries(parsed).forEach(([key, val]) => {
            this.memoryStore.set(key, val);
          });
        }
      }
    } catch (err) {
      console.warn('[CredentialService] Could not decrypt existing credentials file:', err);
    }
  }

  private saveToDisk(): void {
    try {
      this.ensureDirectory();
      const obj: Record<string, any> = {};
      this.memoryStore.forEach((val, key) => {
        obj[key] = val;
      });

      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv(ALGORITHM, getDerivedKey(), iv);
      let encrypted = cipher.update(JSON.stringify(obj), 'utf8', 'hex');
      encrypted += cipher.final('hex');
      const authTag = cipher.getAuthTag();

      const output = `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
      fs.writeFileSync(CREDENTIALS_FILE, output, 'utf-8');
    } catch (err) {
      console.error('[CredentialService] Failed to save encrypted credentials to disk:', err);
    }
  }

  /**
   * Encrypts and saves credential payload for a given service
   */
  public saveCredential(payload: CredentialPayload): void {
    const existing = this.memoryStore.get(payload.service) || {};
    const updated = {
      ...existing,
      ...payload,
      updatedAt: new Date().toISOString(),
    };
    this.memoryStore.set(payload.service, updated);
    this.saveToDisk();

    // Also update process.env for current process session
    if (payload.service === 'openai' && payload.apiKey) {
      process.env.OPENAI_API_KEY = payload.apiKey;
    } else if (payload.service === 'gemini' && payload.apiKey) {
      process.env.GEMINI_API_KEY = payload.apiKey;
    } else if (payload.service === 'github') {
      if (payload.githubToken) process.env.GITHUB_TOKEN = payload.githubToken;
      if (payload.githubOwner) process.env.GITHUB_OWNER = payload.githubOwner;
      if (payload.githubRepo) process.env.GITHUB_REPOSITORY = payload.githubRepo;
      if (payload.githubBranch) process.env.GITHUB_BRANCH = payload.githubBranch;
    }
  }

  /**
   * Retrieves raw decrypted credential payload for backend/agent service consumption
   */
  public getCredential(service: 'openai' | 'gemini' | 'github'): any {
    const cred = this.memoryStore.get(service);
    if (cred) return cred;

    // Fallback to process.env
    if (service === 'openai') {
      return { apiKey: process.env.OPENAI_API_KEY || '' };
    }
    if (service === 'gemini') {
      return { apiKey: process.env.GEMINI_API_KEY || '' };
    }
    if (service === 'github') {
      return {
        githubToken: process.env.GITHUB_TOKEN || '',
        githubOwner: process.env.GITHUB_OWNER || '',
        githubRepo: process.env.GITHUB_REPOSITORY || '',
        githubBranch: process.env.GITHUB_BRANCH || 'main',
      };
    }
    return null;
  }

  /**
   * Returns safe masked credential status for frontend display (NEVER exposes raw keys)
   */
  public getStatus(service: 'openai' | 'gemini' | 'github'): CredentialStatus {
    const cred = this.getCredential(service);
    const key = cred?.apiKey || cred?.githubToken || '';
    
    let maskedKey: string | undefined;
    if (key && key.length > 8) {
      maskedKey = `${key.substring(0, 4)}...${key.substring(key.length - 4)}`;
    } else if (key) {
      maskedKey = '********';
    }

    return {
      service,
      configured: Boolean(key && key.trim() !== '' && !key.startsWith('mock_')),
      maskedKey,
      lastTestedAt: cred?.lastTestedAt,
      details: service === 'github' ? {
        owner: cred?.githubOwner || process.env.GITHUB_OWNER || '',
        repo: cred?.githubRepo || process.env.GITHUB_REPOSITORY || '',
        branch: cred?.githubBranch || process.env.GITHUB_BRANCH || 'main',
      } : undefined,
    };
  }

  public setLastTested(service: 'openai' | 'gemini' | 'github', success: boolean): void {
    const cred = this.memoryStore.get(service) || {};
    this.memoryStore.set(service, {
      ...cred,
      lastTestedAt: new Date().toISOString(),
      lastTestSuccess: success,
    });
    this.saveToDisk();
  }

  // ─── Per-project token encryption ────────────────────────────────────────────

  /**
   * Encrypts a raw GitHub PAT for per-project storage in MongoDB.
   * Returns ciphertext, iv, and auth_tag — all as hex strings.
   * The raw token is NEVER stored.
   */
  public encryptToken(rawToken: string): { encrypted_token: string; iv: string; auth_tag: string } {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, getDerivedKey(), iv);
    let encrypted = cipher.update(rawToken, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return {
      encrypted_token: encrypted,
      iv: iv.toString('hex'),
      auth_tag: cipher.getAuthTag().toString('hex'),
    };
  }

  /**
   * Decrypts a stored per-project GitHub PAT.
   * Throws if decryption fails (tampered data or wrong key).
   */
  public decryptToken(encrypted_token: string, iv: string, auth_tag: string): string {
    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      getDerivedKey(),
      Buffer.from(iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(auth_tag, 'hex'));
    let decrypted = decipher.update(encrypted_token, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}

export const credentialService = new CredentialService();
