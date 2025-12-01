import { v } from 'convex/values';
import { mutation, query } from './_generated/server';

const SHOW_COMMNETS = true;

export const list = query({
  args: {
    chatId: v.id('chats'),
  },
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query('messages')
      .withIndex('by_chat', (q) => q.eq('chatId', args.chatId))
      .order('asc')
      .collect();

    if (SHOW_COMMNETS) {
      console.log('REtrived Mesasged', {
        chatId: args.chatId,
        count: messages.length,
      });
    }
    return messages;
  },
});

export const send = mutation({
  args: {
    chatId: v.id('chats'),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    const messagesId = await ctx.db.insert('messages', {
      chatId: args.chatId,
      content: args.content.replace(/\n/g, '\\n'),
      role: 'user',
      createdAt: Date.now(),
    });
    return messagesId;
  },
});

export const store = mutation({
  args: {
    chatId: v.id('chats'),
    content: v.string(),
    role: v.union(v.literal('user'), v.literal('assistant')),
  },
  handler: async (ctx, args) => {
    const messageId = await ctx.db.insert('messages', {
      chatId: args.chatId,
      content: args.content
        .replace(/\n/g, '\\n')
        
        .replace(/\\/g, '\\\\'),
      role: args.role,
      createdAt: Date.now(),
    });
    return messageId;
  },
});



export const getFirstMessage = query({
  args: { chatId: v.id('chats') },
  handler: async (ctx, args) => {
    const messages = await ctx.db
      .query('messages')
      .withIndex('by_chat', (q) => q.eq('chatId', args.chatId))
      .order('asc') // Get oldest first
      .filter((q) => q.eq(q.field('role'), 'user')) 
      .first();

    return messages;
  },
});

export const getLastMessage = query({
  args: { chatId: v.id('chats') },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error('Not authenticated');
    }

    const chat = await ctx.db.get(args.chatId);
    if (!chat || chat.userId !== identity.subject) {
      throw new Error('Unauthorized');
    }

    const message = await ctx.db
      .query('messages')
      .withIndex('by_chat', (q) => q.eq('chatId', args.chatId))
      .order('desc')
      .first();

    return message;
  },
});