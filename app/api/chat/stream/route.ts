import { api } from '@/convex/_generated/api';
import { getConvexClient } from '@/lib/convex';
import { ChatrequestBody, StreamMessage, StreamMessageType } from '@/lib/types';
import { auth } from '@clerk/nextjs/server';
import { Content } from 'next/font/google';
import { NextResponse } from 'next/server';

function sendSSEMessage(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  data: StreamMessage
) {
  const encoder = new TextEncoder();
  return writer.write(
    encoder.encode(
      `${SSE_DATA_PREFIX}${JSON.stringify(data)}${SSE_LINE_DELIMITER}`
    )
  );
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return new Error('Unauthorized', { cause: 'Missing userId' });
    }

    const { messages, newMessage, chatId } =
      (await req.json()) as ChatrequestBody;

    const convex = getConvexClient();

    const stream = new TransformStream({}, { highWaterMark: 1024 });
    const writer = stream.writable.getWriter();

    const response = new Response(stream.readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });

    const stratStream = async () => {
      try {
        await sendSSEMessage(writer, { type: StreamMessageType.Connected });
 

        await convex.mutation(api.messages.send, {
          chatId, content: newMessage
        })
        

         

      } catch (error) {
        console.log('Error in chatAPI ', error);
        return NextResponse.json(
          { error: 'Failed to process chat request' } as const,
          { status: 500 }
        );
      }
    };

    stratStream();

    return response;
  } catch (error) {
    console.log('Error in chat API', error);
    return NextResponse.json(
      { error: 'Failed to procces chat request' } as const,
      { status: 500 }
    );
  }
}
