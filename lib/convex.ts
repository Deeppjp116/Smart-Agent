// lib/convex.ts
// Client-side Convex client (no Node.js dependencies)

import { ConvexHttpClient } from 'convex/browser';

let cachedClient: ConvexHttpClient | null = null;

export function getConvexClient() {
  // Return cached client if it exists
  if (cachedClient) {
    return cachedClient;
  }

  const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? '';

  if (!url) {
    throw new Error('NEXT_PUBLIC_CONVEX_URL must be set');
  }

  // Create simple Convex client for browser
  const client = new ConvexHttpClient(url);

  // Cache the client
  cachedClient = client;

  return client;
}

// Optional: Reset the cached client
export function resetConvexClient() {
  cachedClient = null;
}
