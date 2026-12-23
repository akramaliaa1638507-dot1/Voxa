/**
 * Hashes the optional Secret Voice Passcode locally using SHA-256 so the PIN is never
 * stored in plaintext inside localStorage or exported JSON backups.
 */
export async function hashVoicePasscode(pin: string): Promise<string> {
  const normalized = pin.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const bytes = new TextEncoder().encode(`voxaos-pin-v1:${normalized}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal fallback for non-secure contexts
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash << 5) - hash + normalized.charCodeAt(i);
    hash |= 0;
  }
  return `fallback-${Math.abs(hash)}`;
}

export async function verifyVoicePasscode(
  spokenText: string,
  storedHash: string,
): Promise<boolean> {
  if (!storedHash) return true;
  const candidate = spokenText.trim();
  if (!candidate) return false;
  const fullHash = await hashVoicePasscode(candidate);
  if (fullHash === storedHash) return true;
  // Also tolerate stripped spaces/punctuation when numbers are dictated (e.g. "4 2 1 9")
  const compact = candidate.replace(/[^a-zA-Z0-9]/g, '');
  if (compact && compact !== candidate) {
    const compactHash = await hashVoicePasscode(compact);
    if (compactHash === storedHash) return true;
  }
  return false;
}
