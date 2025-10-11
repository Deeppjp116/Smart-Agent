import {
  MemorySaver,
  MessagesAnnotation,
  START,
  StateGraph,
} from '@langchain/langgraph';
import { optimizeMessages, runAgent, shouldContinue, toolNode } from './agent';
import { BaseMessage } from '@langchain/core/messages';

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
