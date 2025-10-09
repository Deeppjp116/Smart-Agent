import {
  AIMessage,
  BaseMessage,
  MessageContent,
  SystemMessage,
  trimMessages,
} from '@langchain/core/messages';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { END, MessagesAnnotation } from '@langchain/langgraph';

import { ToolNode } from '@langchain/langgraph/prebuilt';
import wxflows from '@wxflows/sdk/langchain';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import SYSTEM_MESSAGE from '@/constants/systemMessage';
import { InMemoryCache } from '@langchain/core/caches';
import { Generation } from '@langchain/core/outputs';

/**
 * A message trimmer that shortens the conversation history to a manageable size.
 * This helps prevent exceeding the model's context window limit.
 */
export const trimmer = trimMessages({
  maxTokens: 10,
  strategy: 'last',
  tokenCounter: (msgs) => msgs.length,
  includeSystem: true,
  allowPartial: false,
  startOn: 'human',
});

/**
 * Initializes the client to connect to your wxflows GraphQL backend.
 * This is how the agent gets access to your custom-defined tools.
 */
export const toolClient = new wxflows({
  endpoint: process.env.WXFLOWS_ENDPOINT || '',
  apikey: process.env.WXFLOWS_APIKEY,
});

/**
 * Fetches the tools defined in your wxflows project.
 */
export const tools = await toolClient.lcTools;

/**
 * Creates a LangGraph node that executes the fetched tools.
 * When the agent decides to use a tool, this node is responsible for running it.
 */
export const toolNode = new ToolNode(tools);

/**
 * Initializes and configures the Gemini language model.
 * @returns An instance of the ChatGoogleGenerativeAI model.
 */
export const initialiseModel = () => {
  const model = new ChatGoogleGenerativeAI({
    model: 'gemini-2.5-pro-latest', // or "gemini-1.5-flash-latest" for faster responses
    apiKey: process.env.GOOGLE_API_KEY,
    temperature: 0.7,
    maxOutputTokens: 4096,
    streaming: true,
    // Callbacks for logging and monitoring the LLM's activity.
    callbacks: [
      {
        handleLLMStart: async () => {
          console.log('🤖 Starting LLM call');
        },
        handleLLMEnd: async (output) => {
          console.log('🤖 End LLM call', output);
          const usage = output.llmOutput?.usage;
          if (usage) {
            console.log('📊 Token Usage:', {
              input_tokens: usage.promptTokens,
              output_tokens: usage.completionTokens,
              total_tokens: usage.totalTokens,
            });
          }
        },
        handleLLMError: async (err) => {
          console.error('❌ LLM Error:', err);
        },
        // handleLLMNewToken: async (token: string) => {
        //   // console.log("🔤 New token:", token);
        // },
      },
    ],
    // Binds the tools to the model, making it aware of what functions it can call.
  }).bindTools(tools);

  return model;
};

/**
 * This function acts as a router in the state graph. It decides the next step
 * based on the last message from the AI.
 * @param state The current state of the graph, containing all messages.
 * @returns A string indicating the next node to execute ('tools' or END).
 */
export function shouldContinue(state: typeof MessagesAnnotation.State) {
  const messages = state.messages;
  const lastMessage = messages[messages.length - 1] as AIMessage;

  // If the LLM makes a tool call, then we route to the "tools" node.
  if (lastMessage.tool_calls?.length) {
    return 'tools';
  }

  // If the last message is a tool message, route back to agent.
  if (lastMessage.content && lastMessage._getType() === 'tool') {
    return 'agent';
  }

  // Otherwise, we stop (reply to the user).
  return END;
}

/**
 * A utility function to convert message content (which can be complex) into a simple string.
 * @param content The message content to flatten.
 * @returns A string representation of the content.
 */
export function flattenMessageContent(content: MessageContent): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => c.text || '').join('');
  return '';
}

/**
 * An in-memory cache to store the results of LLM prompts.
 * This prevents re-running the model for the exact same input, saving time and cost.
 */
export const promptCache = new InMemoryCache();

/**
 * The core logic of the agent. This function is executed by the 'agent' node in the graph.
 * It handles prompt creation, caching, and calling the LLM.
 * @param state The current state of the graph.
 * @returns An object containing the AI's response message.
 */
export async function runAgent(state: any) {
  const model = initialiseModel();
  const llmKey = 'gemini-2.5-pro-latest'; // An identifier for the LLM being used.
  const systemContent = SYSTEM_MESSAGE;

  // Create the prompt template with a system message and a placeholder for the conversation history.
  const promptTemplate = ChatPromptTemplate.fromMessages([
    new SystemMessage(systemContent),
    new MessagesPlaceholder('messages'),
  ]);

  // Trim the conversation history to fit within the context window.
  const trimmedMessages = await trimmer.invoke(state.messages);

  // Build the final prompt to be sent to the LLM.
  const prompt = await promptTemplate.invoke({ messages: trimmedMessages });
  const promptKey = JSON.stringify(prompt); // A unique key for caching based on the prompt content.

  // Step 1: Check the cache for an existing response.
  const cached = await promptCache.lookup(llmKey, promptKey);
  if (cached) {
    console.log('⚡ Gemini cache hit');
    // If a cached response is found, return it immediately without calling the LLM.
    return { messages: [new AIMessage({ content: cached[0].text })] };
  }

  // Step 2: If no cache hit, call the Gemini model.
  const response = await model.invoke(prompt);
  const text = flattenMessageContent(response.content);

  // Prepare the response in the format required by the cache.
  const generation: Generation[] = [
    {
      text: text,
      generationInfo: {}, // optional metadata
    },
  ];

  // Step 3: Update the cache with the new response.
  await promptCache.update(llmKey, promptKey, generation);

  // Return the actual response from the LLM.
  return { messages: [response] };
}

/**
 * A function to optimize messages before sending them to the agent.
 * In this setup, it's a simple pass-through because the global cache handles optimization.
 * @param messages The array of messages to optimize.
 * @returns The optimized array of messages.
 */
export function optimizeMessages(messages: BaseMessage[]): BaseMessage[] {
  if (!messages.length) return messages;

  // The global cache we set up earlier will handle prompt caching.
  // This function can remain as is.
  return [...messages];
}
