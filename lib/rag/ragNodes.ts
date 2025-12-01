// /media/deep/D18/Projects/agent_langgraph/lib/rag/ragNodes.ts
import { AIMessage, SystemMessage } from '@langchain/core/messages';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import { getVectorStoreManager } from './vectorStore';
import { CitationFormatter } from './fileProcessor';
import { RAGState, getLastUserQuery } from './ragState';
import {
  initialiseModel,
  trimmer,
  flattenMessageContent,
  promptCache,
} from '@/lib/agent';

/**
 * Node: Retrieve relevant context from vector store
 */
export async function retrieveContextNode(
  state: RAGState,
  threadId: string
): Promise<Partial<RAGState>> {
  console.log("\n--- Executing 'retrieveContext' Node ---");

  // Skip if no files or RAG not needed
  if (!state.hasFiles || !state.useRAG) {
    console.log('⏩ Skipping RAG - no files or RAG not requested');
    return { retrievedContext: [] };
  }

  const query = getLastUserQuery(state);
  if (!query) {
    console.log('⚠️ No user query found');
    return { retrievedContext: [] };
  }

  // Search vector store
  const vectorStore = getVectorStoreManager();
  const retrievedDocs = await vectorStore.searchDocuments(threadId, query, 4);

  console.log(`✅ Retrieved ${retrievedDocs.length} relevant chunks`);

  return {
    retrievedContext: retrievedDocs,
  };
}

/**
 * Node: RAG-enhanced agent with context injection
 */
export async function ragAgentNode(
  state: RAGState
): Promise<Partial<RAGState>> {
  console.log("\n--- Executing 'ragAgent' Node ---");

  const model = await initialiseModel();
  const llmKey = 'gemini-2.5-flash';

  // Build system message with optional context
  let systemContent = getRAGSystemMessage();

  // Add retrieved context if available
  if (state.retrievedContext && state.retrievedContext.length > 0) {
    const contextSection = CitationFormatter.formatContextWithCitations(
      state.retrievedContext
    );
    systemContent = `${systemContent}\n\n${contextSection}\n\n**IMPORTANT**: Base your answer on the sources provided above. Reference specific files when answering.`;
  }

  console.log('📋 System Message Length:', systemContent.length);

  const promptTemplate = ChatPromptTemplate.fromMessages([
    new SystemMessage(systemContent),
    new MessagesPlaceholder('messages'),
  ]);

  // Trim messages to fit context window
  const trimmedMessages = await trimmer.invoke(state.messages);
  const prompt = await promptTemplate.invoke({ messages: trimmedMessages });
  const promptKey = JSON.stringify(prompt);

  // Check cache
  const cached = await promptCache.lookup(llmKey, promptKey);
  if (cached) {
    console.log('⚡ Cache hit');
    return {
      messages: [new AIMessage({ content: cached[0].text })],
    };
  }

  // Call LLM
  const response = await model.invoke(prompt);
  let responseText = flattenMessageContent(response.content);

  // Add source footer if context was used
  if (state.retrievedContext && state.retrievedContext.length > 0) {
    responseText = CitationFormatter.addSourceFooter(
      responseText,
      state.retrievedContext
    );
  }

  const generation = [{ text: responseText, generationInfo: {} }];
  await promptCache.update(llmKey, promptKey, generation);

  return {
    messages: [new AIMessage({ content: responseText })],
  };
}

/**
 * Generate system message for RAG agent
 */
function getRAGSystemMessage(): string {
  return `You are a helpful AI assistant with access to uploaded documents.

**Your Capabilities:**
- Answer questions based on uploaded files (PDFs, DOCX, TXT, etc.)
- Provide accurate information with proper citations
- Explain concepts clearly and concisely

**Response Guidelines:**
1. **Use uploaded sources**: When answering, prioritize information from uploaded documents
2. **Cite your sources**: Reference which file information came from
3. **Be precise**: Quote or paraphrase accurately from sources
4. **Acknowledge limitations**: If information isn't in the documents, say so
5. **Stay helpful**: If documents don't contain the answer, offer to help in other ways

**Citation Format:**
- Always mention the filename when referencing information
- Example: "According to your document 'report.pdf', ..."
- If multiple files are relevant, acknowledge all sources

**When no documents are uploaded:**
- Use your general knowledge
- Be clear you're not referencing specific documents`;
}

/**
 * Router: Decide if RAG retrieval is needed
 */
export function shouldRetrieveContext(state: RAGState): string {
  console.log("--- Executing 'shouldRetrieveContext' Router ---");

  // Check if files exist and query seems to reference them
  if (!state.hasFiles) {
    console.log("Decision: No files uploaded -> skip to 'agent'");
    return 'agent';
  }

  const query = getLastUserQuery(state).toLowerCase();

  // Keywords that suggest document reference
  const documentKeywords = [
    'document',
    'file',
    'uploaded',
    'pdf',
    'according to',
    'in the',
    'summary',
    'what does',
    'explain',
    'tell me about',
  ];

  const needsContext = documentKeywords.some((keyword) =>
    query.includes(keyword)
  );

  if (needsContext || query.length > 20) {
    // Longer queries likely need context
    console.log("Decision: Query needs context -> route to 'retrieve'");
    return 'retrieve';
  }

  console.log("Decision: Simple query -> skip to 'agent'");
  return 'agent';
}

/**
 * Handle file deletion
 */
export const handleDeleteFile = async (fileName: string) => {
  if (!currentChatId) return;

  try {
    const response = await fetch(
      `/api/files/${currentChatId}?file=${encodeURIComponent(fileName)}`,
      { method: 'DELETE' }
    );

    const data = await response.json();

    if (data.success) {
      await fetchFiles();
    }
  } catch (err) {
    console.error('Failed to delete files:', err);
  }
};
