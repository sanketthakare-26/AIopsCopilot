import { Schema, model, Document, Types } from 'mongoose';

/**
 * GitHubCredential — encrypted storage for per-project GitHub PATs.
 * Raw tokens are NEVER persisted in plaintext.
 * Encryption/decryption is handled exclusively by CredentialService.
 */
export interface IGitHubCredential extends Document {
  label: string;               // Human-readable label e.g. "my-org production token"
  github_username: string;     // GitHub account/org username
  encrypted_token: string;     // AES-256-GCM ciphertext (hex)
  iv: string;                  // Initialisation vector (hex)
  auth_tag: string;            // GCM authentication tag (hex)
  owner_id: string;            // Owning user/org identifier
  created_at: Date;
  updated_at: Date;
}

const GitHubCredentialSchema = new Schema<IGitHubCredential>(
  {
    label: {
      type: String,
      required: [true, 'Credential label is required'],
      trim: true,
    },
    github_username: {
      type: String,
      required: [true, 'GitHub username is required'],
      trim: true,
    },
    encrypted_token: {
      type: String,
      required: [true, 'Encrypted token is required'],
    },
    iv: {
      type: String,
      required: [true, 'IV is required for decryption'],
    },
    auth_tag: {
      type: String,
      required: [true, 'Auth tag is required for decryption'],
    },
    owner_id: {
      type: String,
      required: [true, 'owner_id is required'],
      index: true,
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  }
);

GitHubCredentialSchema.set('toJSON', {
  virtuals: true,
  transform: function (_doc, ret: Record<string, any>) {
    if (ret._id) ret.id = ret._id.toString();
    // SECURITY: never expose encrypted internals to JSON consumers
    delete ret.encrypted_token;
    delete ret.iv;
    delete ret.auth_tag;
    return ret;
  },
});

export const GitHubCredential = model<IGitHubCredential>(
  'GitHubCredential',
  GitHubCredentialSchema
);
