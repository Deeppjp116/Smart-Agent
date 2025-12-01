// lib/convex-server.ts
// Server-side only Convex client with IPv4 enforcement

import { ConvexHttpClient } from 'convex/browser';
import { Agent, setGlobalDispatcher } from 'undici';
import dns from 'dns';

// Force IPv4 DNS resolution globally
dns.setDefaultResultOrder('ipv4first');

// Create a custom Undici agent that only connects via IPv4
const agent = new Agent({
  connect: {
    family: 4, // Force IPv4
    timeout: 60000,
  },
  keepAliveTimeout: 10000,
  keepAliveMaxTimeout: 600000,
});

// Set this as the global dispatcher for all fetch requests
setGlobalDispatcher(agent);

let cachedClient: ConvexHttpClient | null = null;

export function getConvexServerClient() {
  // Return cached client if it exists
  if (cachedClient) {
    return cachedClient;
  }

  const url =
    process.env.CONVEX_URL ?? process.env.NEXT_PUBLIC_CONVEX_URL ?? '';

  if (!url) {
    throw new Error('CONVEX_URL or NEXT_PUBLIC_CONVEX_URL must be set');
  }

  // Create Convex client
  const client = new ConvexHttpClient(url);

  console.log('Convex server client initialized with IPv4-only Undici agent');

  // Cache the client
  cachedClient = client;

  return client;
}

// Optional: Reset the cached client
export function resetConvexServerClient() {
  cachedClient = null;
}
