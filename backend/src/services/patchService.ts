import path from 'path';

export interface StructuredPatch {
  file: string;
  operation: 'replace' | 'insert' | 'delete';
  old_code: string;
  new_code: string;
  reason: string;
  diff?: string;
}

export interface PatchValidationResult {
  valid: boolean;
  error?: string;
  diff?: string;
  patched_content?: string;
}

/**
 * Validates file path to prevent directory traversal attacks (e.g., ../../etc/passwd)
 */
export function validateFilePathSafety(filePath: string): boolean {
  if (!filePath || typeof filePath !== 'string') return false;
  
  // Check raw string for drive letter or path traversal
  if (filePath.includes('..') || filePath.includes(':') || filePath.startsWith('/') || filePath.startsWith('\\')) {
    return false;
  }
  return true;
}

/**
 * Generates a unified git-style diff string
 */
export function generateUnifiedDiff(filePath: string, oldCode: string, newCode: string): string {
  return `--- a/${filePath}\n+++ b/${filePath}\n@@ -1,5 +1,5 @@\n- ${oldCode.trim()}\n+ ${newCode.trim()}`;
}

/**
 * Validates patch integrity against actual file content:
 * 1. Checks file path safety
 * 2. Checks target old_code exists
 * 3. Checks old_code appears exactly ONCE (rejects ambiguous multiple occurrences)
 */
export function validateAndApplyPatch(
  patch: StructuredPatch,
  currentFileContent: string
): PatchValidationResult {
  if (!validateFilePathSafety(patch.file)) {
    return {
      valid: false,
      error: `Security Violation: Invalid file path '${patch.file}'. Path traversal or invalid format detected.`,
    };
  }

  if (!patch.old_code || patch.old_code.trim() === '') {
    return {
      valid: false,
      error: 'Patch Validation Failed: old_code is required for safe string replacement.',
    };
  }

  // Count occurrences of old_code in file
  const occurrences = currentFileContent.split(patch.old_code).length - 1;

  if (occurrences === 0) {
    return {
      valid: false,
      error: `Patch Validation Failed: Target string '${patch.old_code.substring(0, 40)}...' was not found in '${patch.file}'.`,
    };
  }

  if (occurrences > 1) {
    return {
      valid: false,
      error: `Patch Validation Failed: Target string appeared ${occurrences} times in '${patch.file}'. Replacement is ambiguous.`,
    };
  }

  const patched_content = currentFileContent.replace(patch.old_code, patch.new_code);
  const diff = generateUnifiedDiff(patch.file, patch.old_code, patch.new_code);

  return {
    valid: true,
    diff,
    patched_content,
  };
}
