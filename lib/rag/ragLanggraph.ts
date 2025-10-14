import { MemorySaver, START, StateGraph, END } from '@langchain/langgraph';
import { BaseMessage, AIMessage } from '@langchain/core/messages';
import { toolNode } from '@/lib/agent';
import { RAGStateAnnotation, RAGState } from './ragState';
import { retrieveContextNode, ragAgentNode } from './ragNodes';
import { getVectorStoreManager } from './vectorStore';
import { FileIngestionPipeline } from './fileProcessor';

/**
 * ✅ RAG-Enhanced Workflow
 *
 * Flow:
 * 1. START -> retrieve
 * 2. retrieve -> ragAgent
 * 3. ragAgent -> tools (if tool calls)
 * 4. tools -> ragAgent (for processing)
 * 5. End when no tool calls
 */
const createRAGWorkflow = () => {
  const workflow = new StateGraph(RAGStateAnnotation)
    // Add nodes
    .addNode('retrieve', async (state: RAGState, config) => {
      const threadId = config?.configurable?.thread_id;
      return await retrieveContextNode(state, threadId);
    })
    .addNode('ragAgent', ragAgentNode)
    .addNode('tools', toolNode)

    // Entry point
    .addEdge(START, 'retrieve')

    // Always go to agent after retrieval
    .addEdge('retrieve', 'ragAgent')

    // Agent can call tools or end
    .addConditionalEdges('ragAgent', (state: RAGState) => {
      const messages = state.messages || [];
      const lastMessage = messages[messages.length - 1] as AIMessage;

      if (lastMessage.tool_calls?.length) {
        console.log("Decision: Route to 'tools' node");
        return 'tools';
      }

      console.log('Decision: End execution');
      return END;
    })

    // Tools always return to agent
    .addEdge('tools', 'ragAgent');

  return workflow;
};

/**
 * Main entry point for submitting questions with RAG
 */
export async function submitQuestionWithRAG(
  messages: BaseMessage[],
  chatId: string
): Promise<any> {
  const vectorStore = getVectorStoreManager();
  const hasFiles = await vectorStore.hasDocuments(chatId);

  const lastMessage = messages[messages.length - 1];
  const lastContent =
    typeof lastMessage.content === 'string'
      ? lastMessage.content
      : JSON.stringify(lastMessage.content);

  const useRAG = hasFiles && lastContent.length > 0;

  console.log(
    `\n🔄 Processing question (hasFiles: ${hasFiles}, useRAG: ${useRAG})`
  );

  const workflow = createRAGWorkflow();
  const checkpointer = new MemorySaver();
  const app = workflow.compile({ checkpointer });

  const stream = await app.streamEvents(
    {
      messages,
      hasFiles,
      useRAG,
      uploadedFiles: [],
      retrievedContext: [],
    },
    {
      version: 'v2',
      configurable: { thread_id: chatId },
      streamMode: 'messages',
      runId: chatId,
    }
  );

  return stream;
}

/**
 * File upload handler - accepts a buffer directly
 */
export async function handleFileUpload(
  buffer: Buffer,
  filename: string, // <-- filePath parameter removed
  chatId: string
): Promise<{
  success: boolean;
  metadata?: any;
  error?: string;
}> {
  console.log(`\n📤 Processing file upload: ${filename}`);

  try {
    // Step 1: Ingest file (extract text, chunk, etc.)
    const pipeline = new FileIngestionPipeline();
    const { documents, metadata } = await pipeline.ingestFile(buffer, filename);

    // Step 2: Add to vector store
    const vectorStore = getVectorStoreManager();
    await vectorStore.addDocuments(chatId, documents, metadata);

    console.log(`✅ File successfully added to knowledge base`);

    return {
      success: true,
      metadata: {
        filename: metadata.filename,
        fileType: metadata.fileType,
        chunks: metadata.chunkCount,
        uploadedAt: metadata.uploadedAt,
      },
    };
  } catch (error) {
    console.error('❌ File upload failed:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Get all files uploaded in a thread
 */
export async function getThreadFiles(chatId: string) {
  const vectorStore = getVectorStoreManager();
  return await vectorStore.getThreadFiles(chatId);
}

/**
 * Delete all files in a thread
 */
export async function clearThreadFiles(chatId: string) {
  const vectorStore = getVectorStoreManager();
  await vectorStore.deleteCollection(chatId);
  console.log(`🗑️ Cleared all files for thread: ${chatId}`);
}
