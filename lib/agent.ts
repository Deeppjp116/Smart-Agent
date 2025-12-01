// /media/deep/D18/Projects/agent_langgraph/lib/agent.ts
import {
  AIMessage,
  BaseMessage,
  MessageContent,
  SystemMessage,
  trimMessages,
} from '@langchain/core/messages';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { END, MessagesAnnotation } from '@langchain/langgraph';
import { SYSTEM_MESSAGE } from '../constants/systemMessage';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import { InMemoryCache } from '@langchain/core/caches';
import { Generation } from '@langchain/core/outputs';

// ✅ MCP imports (replacing wxflows)
import { createMCPToolClient } from './mcp/adapter';
import { Agent } from 'http';

export const trimmer = trimMessages({
  maxTokens: 8, // <-- keep last 8 messages as short-term memory
  strategy: 'last',
  tokenCounter: (msgs) => msgs.length,
  includeSystem: true,
  allowPartial: false,
  startOn: 'human',
});

/**
 * ✅ Initialize MCP tool client (replaces wxflows)
 */
export const toolClient = createMCPToolClient({
  endpoint: process.env.MCP_ENDPOINT || 'http://localhost:3000/api/mcp',
});

/**
 * ✅ Fetch tools from MCP server (replaces wxflows.lcTools)
 */
export const tools = await toolClient.getLangChainTools();

/**
 * Creates a LangGraph node that executes the fetched tools.
 */
export const toolNode = new ToolNode(tools);

/**
 * Generates dynamic tool descriptions for the system message.
 * This makes the system message scalable - add/remove tools without changing the prompt!
 */
function generateToolDescriptions() {
  if (!tools || tools.length === 0) {
    return 'No tools are currently available.';
  }

  const toolList = tools
    .map((tool) => {
      // Extract tool metadata (name, description)
      const name = tool.name || 'Unknown Tool';
      const description = tool.description || 'No description available';

      return `- **${name}**: ${description}`;
    })
    .join('\n');

  return `
## 🛠️ Available Tools

You have access to the following tools:

${toolList}

**Usage Guidelines:**
- Use tools when you need external information or capabilities
- Explain what tool you're using and why
- Share or summarize tool results clearly
- If a tool fails, explain the error and try a different approach
`;
}

/**
 * Generates the complete system message with dynamic tool information
 */
function getSystemMessage(): string {
  const toolDescriptions = generateToolDescriptions();
  return `${SYSTEM_MESSAGE}\n\n${toolDescriptions}`;
}

/**
 * Initializes and configures the Gemini language model.
 * Tools are bound dynamically here!
 */
export const initialiseModel = async () => {
  const model = new ChatGoogleGenerativeAI({
    model: 'gemini-2.5-flash',
    apiKey: process.env.GOOGLE_API_KEY,
    temperature: 0.7,
    maxOutputTokens: 4096,
    streaming: true,
    callbacks: [
      {
        handleLLMStart: async (llm, prompts) => {
          console.log('🤖 Starting LLM call', { llm, prompts });
        },
        handleLLMEnd: async (output) => {
          console.log('🤖 End LLM call', JSON.stringify(output, null, 2));
          const usage = output.llmOutput?.tokenUsage;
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
      },
    ],
  }).bindTools(tools); // ✅ Tools are bound dynamically from MCP!

  return model;
};

/**
 * Router function to decide next step in the graph.
 */
export function shouldContinue(state: typeof MessagesAnnotation.State) {
  console.log("--- Executing 'shouldContinue' Router ---");
  const { messages } = state;
  const lastMessage = messages[messages.length - 1] as AIMessage;

  if (lastMessage.tool_calls?.length) {
    console.log("Decision: Route to 'tools' node.");
    return 'tools';
  }

  if (lastMessage.content && lastMessage._getType() === 'tool') {
    console.log("Decision: Route to 'agent' node.");
    return 'agent';
  }

  console.log('Decision: End execution.');
  return END;
}

/**
 * Utility to flatten message content to string.
 */
export function flattenMessageContent(content: MessageContent): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => c.text || '').join('');
  return '';
}

/**
 * In-memory cache for LLM responses.
 */
export const promptCache = new InMemoryCache();

/**
 */
export async function runAgent(state: any) {
  console.log("\n--- Executing 'runAgent' Node ---");
  console.log('Initial State:', JSON.stringify(state, null, 2));

  const model = await initialiseModel();
  const llmKey = 'gemini-2.5-flash';

  const systemContent = getSystemMessage();
  console.log('📋 System Message:', systemContent);

  const promptTemplate = ChatPromptTemplate.fromMessages([
    new SystemMessage(systemContent),
    new MessagesPlaceholder('messages'),
  ]);

  const trimmedMessages = await trimmer.invoke(state.messages);
  const prompt = await promptTemplate.invoke({ messages: trimmedMessages });
  const promptKey = JSON.stringify(prompt);

  // Check cache
  const cached = await promptCache.lookup(llmKey, promptKey);
  if (cached) {
    console.log('⚡ Gemini cache hit');
    const cachedMsg = new AIMessage({ content: cached[0].text });

    // append to state so future runs see this message
    state.messages = [...(state.messages || []), cachedMsg];

    return {
      messages: state.messages,
    };
  }

  // Call LLM
  const response = await model.invoke(prompt);
  const text = flattenMessageContent(response.content);

  const generation: Generation[] = [
    {
      text: text,
      generationInfo: {},
    },
  ];

  // Update cache
  await promptCache.update(llmKey, promptKey, generation);

  // Append model response to conversation state so it's available next call
  state.messages = [...(state.messages || []), response];

  return { messages: state.messages };
}

/**
 * Message optimization (pass-through with global cache).
 */
export function optimizeMessages(messages: BaseMessage[]): BaseMessage[] {
  if (!messages.length) return messages;
  return [...messages];
}
