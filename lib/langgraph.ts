import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  trimMessages,
} from '@langchain/core/messages';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import {
  END,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { MemorySaver } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import wxflows from '@wxflows/sdk/langchain';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import SYSTEM_MESSAGE from '@/constants/systemMessage';
import { InMemoryCache } from '@langchain/core/caches';
import { Generation } from '@langchain/core/outputs';

// Trim the messages to manage conversation history
const trimmer = trimMessages({
  maxTokens: 10,
  strategy: 'last',
  tokenCounter: (msgs) => msgs.length,
  includeSystem: true,
  allowPartial: false,
  startOn: 'human',
});

// Connect to wxflows
const toolClient = new wxflows({
  endpoint: process.env.WXFLOWS_ENDPOINT || '',
  apikey: process.env.WXFLOWS_APIKEY,
});

// Retrieve the tools
const tools = await toolClient.lcTools;
const toolNode = new ToolNode(tools);

// Connect to the LLM provider with Gemini
const initialiseModel = () => {
  const model = new ChatGoogleGenerativeAI({
    model: 'gemini-2.5-pro-latest', // or "gemini-1.5-flash-latest" for faster responses
    apiKey: process.env.GOOGLE_API_KEY,
    temperature: 0.7,
    maxOutputTokens: 4096,
    streaming: true,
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
  }).bindTools(tools);

  return model;
};

// Define the function that determines whether to continue or not
function shouldContinue(state: typeof MessagesAnnotation.State) {
  const messages = state.messages;
  const lastMessage = messages[messages.length - 1] as AIMessage;

  // If the LLM makes a tool call, then we route to the "tools" node
  if (lastMessage.tool_calls?.length) {
    return 'tools';
  }

  // If the last message is a tool message, route back to agent
  if (lastMessage.content && lastMessage._getType() === 'tool') {
    return 'agent';
  }

  // Otherwise, we stop (reply to the user)
  return END;
}

function flattenMessageContent(content: MessageContent): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => c.text || '').join('');
  return '';
}

const promptCache = new InMemoryCache();

// Separate function for the agent logic
async function runAgent(state: any) {
  const model = initialiseModel();
  const llmKey = 'gemini-2.5-pro-latest'; // your LLM identifier
  const systemContent = SYSTEM_MESSAGE;

  // Create prompt template
  const promptTemplate = ChatPromptTemplate.fromMessages([
    new SystemMessage(systemContent),
    new MessagesPlaceholder('messages'),
  ]);

  // Trim messages
  const trimmedMessages = await trimmer.invoke(state.messages);

  // Build prompt
  const prompt = await promptTemplate.invoke({ messages: trimmedMessages });
  const promptKey = JSON.stringify(prompt);

  // Check cache
  const cached = await promptCache.lookup(llmKey, promptKey);
  if (cached) {
    console.log('⚡ Gemini cache hit');
    return { messages: [cached[0].text] };
  }

  // Call Gemini model
  const response = await model.invoke(prompt);
  const text = flattenMessageContent(response.content);

  // Prepare generation array for cache
  const generation: Generation[] = [
    {
      text: text,
      generationInfo: {}, // optional metadata
    },
  ];

  // Cache response
  await promptCache.update(llmKey, promptKey, generation);

  // Return the actual response
  return { messages: [response] };
}

// Usage in addNode

const createWorkflow = () => {
  return new StateGraph(MessagesAnnotation)
    .addNode('agent', async (state) => {
      return await runAgent(state);
    })
    .addNode('tools', toolNode)
    .addEdge(START, 'agent')
    .addConditionalEdges('agent', shouldContinue)
    .addEdge('tools', 'agent');
};

// Note: Gemini doesn't have the same caching mechanism as Anthropic
// This function is simplified since Gemini handles optimization differently
function optimizeMessages(messages: BaseMessage[]): BaseMessage[] {
  if (!messages.length) return messages;

  // The global cache we set up earlier will handle prompt caching.
  // This function can remain as is.
  return [...messages];
}

export async function submitQuestion(messages: BaseMessage[], chatId: string) {
  // Optimize messages (simplified for Gemini)
  const optimizedMessages = optimizeMessages(messages);
  // console.log("🔒🔒🔒 Messages:", optimizedMessages);

  // Create workflow with chatId
  const workflow = createWorkflow();

  // Create a checkpoint to save the state of the conversation
  const checkpointer = new MemorySaver();
  const app = workflow.compile({ checkpointer });

  const stream = await app.streamEvents(
    { messages: optimizedMessages },
    {
      version: 'v2',
      configurable: { thread_id: chatId },
      streamMode: 'messages',
      runId: chatId,
    }
  );
  return stream;
}
