import { Request, Response, NextFunction } from 'express';
import { GitHubCredential } from '../models/GitHubCredential.js';
import { credentialService } from '../services/credentialService.js';

// ──────────────────────────────────────────────────────────────────────────────
// Helper — resolve owner_id from request.
// Since this app is currently single-tenant, we use a fixed sentinel value.
// Swap this for req.user.id when an auth layer is introduced.
// ──────────────────────────────────────────────────────────────────────────────
function getOwnerId(_req: Request): string {
  return 'default_owner';
}

/**
 * POST /api/credentials/github
 * Encrypts and stores a new GitHub Personal Access Token.
 * The raw token is NEVER echoed back or stored in plaintext.
 */
export async function createGitHubCredential(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { label, github_username, token } = req.body as {
      label?: string;
      github_username?: string;
      token?: string;
    };

    if (!label?.trim() || !github_username?.trim() || !token?.trim()) {
      res.status(400).json({
        success: false,
        error: 'label, github_username, and token are required.',
      });
      return;
    }

    if (token.length < 10) {
      res.status(400).json({
        success: false,
        error: 'Token appears too short to be a valid GitHub PAT.',
      });
      return;
    }

    const { encrypted_token, iv, auth_tag } = credentialService.encryptToken(token);

    const cred = new GitHubCredential({
      label: label.trim(),
      github_username: github_username.trim(),
      encrypted_token,
      iv,
      auth_tag,
      owner_id: getOwnerId(req),
    });

    await cred.save();

    // Return the masked representation — toJSON() strips encrypted fields
    res.status(201).json({
      success: true,
      credential: cred.toJSON(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/credentials/github
 * Lists all stored GitHub credentials for the owner (tokens masked via toJSON).
 */
export async function listGitHubCredentials(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const credentials = await GitHubCredential.find({
      owner_id: getOwnerId(req),
    }).sort({ created_at: -1 });

    res.json({
      success: true,
      credentials: credentials.map((c) => c.toJSON()),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/credentials/github/:id
 * Removes a stored GitHub credential (ownership enforced).
 */
export async function deleteGitHubCredential(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const cred = await GitHubCredential.findById(id);

    if (!cred) {
      res.status(404).json({ success: false, error: 'Credential not found.' });
      return;
    }

    if (cred.owner_id !== getOwnerId(req)) {
      res.status(403).json({ success: false, error: 'Access denied.' });
      return;
    }

    await cred.deleteOne();
    res.json({ success: true, message: 'Credential deleted.' });
  } catch (err) {
    next(err);
  }
}
