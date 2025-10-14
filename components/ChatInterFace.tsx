'use client';

import { Doc, Id } from '@/convex/_generated/dataModel';
import { ArrowRight } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';
import { ChatrequestBody, StreamMessageType } from '@/lib/types';
import { createSSEParser } from '@/lib/createSSEParser';
import { getConvexClient } from '@/lib/convex';
import { api } from '@/convex/_generated/api';
import { formatTerminalOutput } from './helper/formatTerminalOutput';
import MessageBubble from './MessageBubble';
import WelcomeMessage from './WelcomeMessage';

interface ChatInterFaceProps {
  chatId: Id<'chats'>;
  intialMessages: Doc<'messages'>[];
}

// Helper function to generate unique IDs
let messageCounter = 0;
const generateTempId = () => {
  messageCounter += 1;
  return `temp_${messageCounter}_${Date.now()}`;
};

const ChatInterface = ({ chatId, intialMessages }: ChatInterFaceProps) => {
  const [messages, setMessages] = useState<Doc<'messages'>[]>(intialMessages);
  const [input, setInput] = useState('');
  const [isLoading, setisLoading] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState('');
  const [currentTool, setCurrentTool] = useState<{
    name: string;
    input: unknown;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const processStream = async (
    reader: ReadableStreamDefaultReader<Uint8Array>,
    onchunk: (chunk: string) => Promise<void>
  ) => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = new TextDecoder().decode(value);
        await onchunk(chunk);
      }
    } finally {
      reader.releaseLock();
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamedResponse]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trinmedinput = input.trim();
    if (!trinmedinput || isLoading) return;

    setInput('');
    setStreamedResponse('');
    setCurrentTool(null);
    setisLoading(true);

    // Use the helper function for consistent ID generation
    const tempUserId = generateTempId();
    const optimisticUserMessage: Doc<'messages'> = {
      _id: tempUserId as any,
      chatId,
      content: trinmedinput,
      role: 'user',
      createdAt: Date.now(),
    } as Doc<'messages'>;

    setMessages((prev) => [...prev, optimisticUserMessage]);
    let fullResponse = '';

    try {
      const requestBody: ChatrequestBody = {
        messages: messages.map((msg) => ({
          role: msg.role,
          content: msg.content,
        })),
        newMessage: trinmedinput,
        chatId,
      };

      const response = await fetch('/api/chat/stream', {
        method: 'post',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) throw new Error(await response.text());
      if (!response.body) throw new Error('No respose body available');

      const parser = createSSEParser();
      const reader = response.body?.getReader();

      await processStream(reader, async (chunk) => {
        const messages = parser.parse(chunk);
        for (const msg of messages) {
          switch (msg.type) {
            case StreamMessageType.Token:
              if ('token' in msg) {
                fullResponse += msg.token;
                setStreamedResponse(fullResponse);
              }
              break;

            case StreamMessageType.ToolStart:
              if ('tool' in msg) {
                setCurrentTool({ name: msg.tool, input: msg.input });
                fullResponse += formatTerminalOutput(msg.tool, msg.input, '');
                setStreamedResponse(fullResponse);
              }
              break;

            case StreamMessageType.ToolEnd:
              if ('tool' in msg && currentTool) {
                // Get both original and NLP output
                const originalOutput = msg.output;
                const nlpOutput = msg.nlpOutput;

                // Replace terminal output with enhanced format
                const lastTerminalIndex =
                  fullResponse.lastIndexOf('<div class="my-4');

                if (lastTerminalIndex !== -1) {
                  // Use enhanced format with NLP + collapsible API response
                  fullResponse =
                    fullResponse.substring(0, lastTerminalIndex) +
                    formatTerminalOutput(
                      msg.tool,
                      currentTool.input,
                      originalOutput,
                      nlpOutput
                    );
                  setStreamedResponse(fullResponse);
                }
                setCurrentTool(null);
              }
              break;

            case StreamMessageType.Error:
              if ('error' in msg) {
                throw new Error(msg.error);
              }
              break;

            case StreamMessageType.Done:
              const assistantMessage: Doc<'messages'> = {
                _id: generateTempId() as any,
                chatId,
                content: fullResponse,
                role: 'assistant',
                createdAt: Date.now(),
              } as Doc<'messages'>;

              const convex = getConvexClient();
              await convex.mutation(api.messages.store, {
                chatId,
                content: fullResponse,
                role: 'assistant',
              });

              setMessages((prev) => [...prev, assistantMessage]);
              setStreamedResponse('');
              return;
          }
        }
      });
    } catch (error) {
      console.log('Error sending message', error);
      setMessages((prev) => prev.filter((msg) => msg._id !== tempUserId));
      setStreamedResponse('Error occurred');
    } finally {
      setisLoading(false);
    }
  };

  return (
    <main className='flex flex-col h-[calc(100vh-theme(spacing.14))]'>
      <section className='flex-1 overflow-y-auto bg-gray-50 p-2 md:p-0'>
        <div className='max-w-4xl mx-auto p-4 space-y-3'>
          {messages?.length === 0 && <WelcomeMessage />}

          {messages?.map((message: Doc<'messages'>) => (
            <MessageBubble
              key={message._id}
              content={message.content}
              isUser={message.role === 'user'}
            />
          ))}

          {streamedResponse && (
            <MessageBubble content={streamedResponse} key='streaming-message' />
          )}

          {isLoading && !streamedResponse && (
            <div className='flex justify-start animate-in fade-in-0'>
              <div className='rounded-2xl px-4 py-3 bg-white text-gray-900 rounded-bl-none shadow-sm ring-1 ring-inset ring-gray-200'>
                <div className='flex items-center gap-1.5'>
                  {[0.3, 0.15, 0].map((delay, i) => (
                    <div
                      key={i}
                      className='h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce'
                      style={{ animationDelay: `-${delay}s` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </section>

      <footer className='border-t bg-white p-4'>
        <form onSubmit={handleSubmit} className='max-w-4xl mx-auto relative'>
          <div className='relative flex items-center'>
            <input
              type='text'
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Message AI Agent...'
              className='flex-1 py-3 px-4 rounded-2xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent pr-12 bg-gray-50 placeholder:text-gray-500'
              disabled={isLoading}
            />
            <Button
              type='submit'
              disabled={isLoading || !input.trim()}
              className={`absolute right-1.5 rounded-xl h-9 w-9 p-0 flex items-center justify-center transition-all ${
                input.trim()
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-400'
              }`}
            >
              <ArrowRight />
            </Button>
          </div>
        </form>
      </footer>
    </main>
  );
};

export default ChatInterface;
