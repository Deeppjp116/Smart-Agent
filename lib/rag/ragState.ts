import { Annotation, MessagesAnnotation } from '@langchain/langgraph';
import { FileMetadata } from './fileProcessor';
import { RetrievedDocument } from './vectorStore';

/**
 * Enhanced state schema with RAG capabilities
 * Extends MessagesAnnotation with file and context tracking
 */
export const RAGStateAnnotation = Annotation.Root({
  // Inherit all message-related state from MessagesAnnotation
  ...MessagesAnnotation.spec,

  // ✅ RAG-specific fields
  uploadedFiles: Annotation<FileMetadata[]>({
    reducer: (current, update) => {
      // Merge new files, avoid duplicates by ID
      const existingIds = new Set(current?.map((f) => f.id) || []);
      const newFiles = update?.filter((f) => !existingIds.has(f.id)) || [];
      return [...(current || []), ...newFiles];
    },
    default: () => [],
  }),

  retrievedContext: Annotation<RetrievedDocument[]>({
    reducer: (_, update) => update || [], // Always use latest retrieval
    default: () => [],
  }),

  hasFiles: Annotation<boolean>({
    reducer: (_, update) => update ?? false,
    default: () => false,
  }),

  // Track if RAG should be active for this query
  useRAG: Annotation<boolean>({
    reducer: (_, update) => update ?? false,
    default: () => false,
  }),
});

/**
 * Type-safe state type for RAG-enhanced workflow
 */
export type RAGState = typeof RAGStateAnnotation.State;

/**
 * Helper function to check if query needs RAG
 */
export function shouldUseRAG(state: RAGState): boolean {
  // Use RAG if:
  // 1. Files are uploaded in this thread
  // 2. User's query might reference files
  return state.hasFiles && state.useRAG;
}

/**
 * Helper to extract user query from messages
 */
export function getLastUserQuery(state: RAGState): string {
  const messages = state.messages || [];
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]._getType() === 'human') {
      const content = messages[i].content;
      return typeof content === 'string' ? content : JSON.stringify(content);
    }
  }
  return '';
}
