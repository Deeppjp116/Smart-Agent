import ChatInterFace from '@/components/ChatInterFace';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { getConvexServerClient } from '@/lib/convex-server';
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';

import React from 'react';

interface ChatPageProps {
  params: Promise<{
    chatId: Id<'chats'>;
  }>;
}

export default async function ChatPage({ params }: ChatPageProps) {
  const { chatId } = await params;

  const { userId } = await auth();

  if (!userId) {
    redirect('/');
  }

  try {
    const convex = getConvexServerClient();

    console.log('Attempting to connect to Convex:', convex.address);

    // Increase timeout and retry attempts
    const maxAttempts = 5;
    const baseTimeout = 2000; // Start with 2 seconds
    let intialMessages;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        console.log(`Convex query attempt ${attempt}/${maxAttempts}...`);

        // Create an AbortController with increasing timeout
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          baseTimeout * attempt
        );

        intialMessages = await Promise.race([
          convex.query(api.messages.list, { chatId }),
          new Promise((_, reject) =>
            setTimeout(
              () => reject(new Error('Query timeout')),
              baseTimeout * attempt
            )
          ),
        ]);

        clearTimeout(timeout);
        console.log('Convex query succeeded');
        break;
      } catch (err: any) {
        console.error(`Convex query attempt ${attempt} failed:`, {
          message: err.message,
          code: err.code,
          cause: err.cause,
        });

        if (attempt >= maxAttempts) {
          throw new Error(
            `Failed to connect to Convex after ${maxAttempts} attempts. ` +
              `Last error: ${err.message} (${err.code || 'unknown code'})`
          );
        }

        // Exponential backoff
        const backoff = 1000 * Math.pow(2, attempt - 1);
        console.log(`Waiting ${backoff}ms before retry...`);
        await new Promise((r) => setTimeout(r, backoff));
      }
    }

    return (
      <>
        <ChatInterFace chatId={chatId} intialMessages={intialMessages} />
      </>
    );
  } catch (error: any) {
    console.error('Error loading chat:', {
      message: error.message,
      stack: error.stack,
      code: error.code,
      cause: error.cause,
    });

    return (
      <div style={{ padding: 24 }}>
        <h2>Unable to load chat</h2>
        <p>
          The server could not reach the backend (Convex). This might be a
          network issue.
        </p>
        <details style={{ marginTop: 16 }}>
          <summary>Error details</summary>
          <pre
            style={{
              background: '#f5f5f5',
              padding: 12,
              borderRadius: 4,
              overflow: 'auto',
              fontSize: 12,
            }}
          >
            {error.message}
            {error.code && `\nCode: ${error.code}`}
          </pre>
        </details>
        <p style={{ marginTop: 16 }}>
          <a href='/dashboard'>← Back to dashboard</a>
        </p>
      </div>
    );
  }
}
