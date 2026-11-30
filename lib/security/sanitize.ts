/**
 * Input sanitization and security helpers
 */
import path from 'path';

/**
 * Escapes characters with special meaning in regular expressions.
 * Prevents ReDoS (Regular Expression Denial of Service) and unintended query wildcard matching.
 */
export function escapeRegex(str: string): string {
  if (typeof str !== 'string') return '';
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Sanitizes a filename to prevent Path / Directory Traversal attacks (e.g. `../../etc/passwd`).
 * Strips path separators, directory traversal sequences, and control characters.
 */
export function sanitizeFilename(filename: string): string {
  if (typeof filename !== 'string') return '';
  // Extract basename to discard directory paths
  const base = path.basename(filename);
  // Remove non-alphanumeric characters except standard safe delimiters: ., -, _
  return base.replace(/[^a-zA-Z0-9.\-_]/g, '');
}

/**
 * Strips potential XSS or script characters from text input.
 */
export function sanitizeText(text: string): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[<>]/g, '')
    .trim();
}
