import ChatInterFace from '@/components/ChatInterFace';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { getConvexClient } from '@/lib/convex';
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';

import React from 'react';

interface ChatPageProps {
  params: Promise<{
    chatId: Id<'chats'>;
  }>;
}

const page = async ({ params }: ChatPageProps) => {
  const { chatId } = await params;

  const { userId } = await auth();

  if (!userId) {
    redirect('/');
  }



  try {
  const convex = getConvexClient();
    const intialMessages = await convex.query(api.messages.list, { chatId });
    

    return <>
    
      <ChatInterFace chatId={chatId} intialMessages={intialMessages} />
      
    </>;
  } catch (error) {
    console.log("error loading chat", error)
    redirect("/dashboard")
    
  }

  
};

export default page;
