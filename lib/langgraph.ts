// /media/deep/D18/Projects/agent_langgraph/lib/langgraph.ts
import {
  MemorySaver,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { runAgent, shouldContinue, toolNode } from './agent';
import { BaseMessage } from '@langchain/core/messages';

const apiKey = process.env.LANGSMITH_API_KEY;
const project = process.env.LANGSMITH_PROJECT;
console.log('LangSmith Project:', project, apiKey);

/**
 * ✅ This file remains UNCHANGED - it already works with MCP!
 * The workflow doesn't care about the tool source (wxflows vs MCP)
 */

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

export async function submitQuestion(messages: BaseMessage[], chatId: string) {
  // Optimize messages (simplified for Gemini)
  // const optimizedMessages = optimizeMessages(messages);
  // // console.log("🔒🔒🔒 Messages:", optimizedMessages);

  // Create workflow with chatId
  const workflow = createWorkflow();

  // Create a checkpoint to save the state of the conversation
  const checkpointer = new MemorySaver();
  const app = workflow.compile({ checkpointer });

  const stream = await app.streamEvents(
    { messages: messages },
    {
      version: 'v2',
      configurable: { thread_id: chatId },
      streamMode: 'messages',
      runId: chatId,
    }
  );

  return stream;
}
