'use client';

import { Doc, Id } from '@/convex/_generated/dataModel';
import { ArrowRight, Truck } from 'lucide-react';
import React, { use, useEffect, useRef, useState } from 'react';
import { Button } from './ui/button';
import { Content } from 'next/font/google';
import { Chatrequest } from '@/lib/types';

interface ChatInterFaceProps {
  chatId: Id<'chats'>;
  intialMessages: Doc<'messages'>[];
}

const ChatInterFace = ({ chatId, intialMessages }: ChatInterFaceProps) => {
  const [messages, setMessages] = useState<Doc<'messages'>[]>(intialMessages);

  const [input, setInput] = useState('');
  const [isLoading, setisLoading] = useState(false);
  const [stremedResponse, setStremedResponse] = useState('');

  const [currentTool, setCurrentTool] = useState<{
    name: string;
    input: unknown;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, stremedResponse]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const trinmedinput = input.trim();
    if (!trinmedinput || isLoading) return;

    setInput('');
    setStremedResponse('');
    setCurrentTool(null);
    setisLoading(true);

    const optimisticUserMessage: Doc<'messages'> = {
      _id: `temp_${Date.now()}`,
      chatId,
      content: trinmedinput,
      role: 'user',
      createdAt: Date.now(),
    } as Doc<'messages'>;

    setMessages((prev) => [...prev, optimisticUserMessage]);

    const fullRespose = '';
    try {
      const requestBody: Chatrequest = {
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
      if (!response.ok) throw new Error('No respose body available');



      // --------- Handle strem Logic --------------
      


    } catch (error) {
      console.log('Error sending message', error);
      setMessages((pres) =>
        pres.filter((msg) => msg._id !== optimisticUserMessage._id)
      );

      setStremedResponse('e rror');
    } finally {
      setisLoading(false);
    }
  };

  return (
    <main className='flex flex-col h-[calc(100vh-theme(spacing.14))]'>
      {/* Messages container */}
      <section className='flex-1'>
        <div>
          {/* Messages */}

          {/* Last MEssages */}
          <div ref={messagesEndRef} />
        </div>
      </section>

      {/* Input form */}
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

export default ChatInterFace;
