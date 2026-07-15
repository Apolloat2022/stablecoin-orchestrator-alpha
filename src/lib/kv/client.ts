import { Redis } from '@upstash/redis';

/**
 * Local dev and Docker keep using the file-based store (no external
 * dependency required — see BUILD_GUIDE.md). On Vercel, serverless
 * functions don't share a persistent writable disk across invocations, so
 * we swap to Upstash Redis there instead. Which backend is active is
 * decided purely by whether these env vars are present.
 *
 * Supports both the legacy Vercel KV var names and the current Upstash
 * Marketplace integration names, since either may be present depending on
 * when the integration was added.
 */
function resolveCredentials(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url, token };
}

export function isKvConfigured(): boolean {
  return resolveCredentials() !== null;
}

let client: Redis | null = null;

export function getRedisClient(): Redis {
  if (client) return client;
  const credentials = resolveCredentials();
  if (!credentials) {
    throw new Error(
      'Redis requested but no KV_REST_API_URL/TOKEN or UPSTASH_REDIS_REST_URL/TOKEN env vars are set.'
    );
  }
  client = new Redis({ url: credentials.url, token: credentials.token });
  return client;
}
