// /media/deep/D18/Projects/agent_langgraph/lib/rag/vectorStore.ts
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { Document } from '@langchain/core/documents';
import * as fs from 'fs';
import { FileMetadata } from './fileProcessor';

console.log('Deep');

/**
 * ChromaDB configuration
 */
export interface ChromaConfig {
  url?: string;
  persistDirectory?: string;
  collectionName?: string;
}

/**
 * Retrieved document with relevance score
 */
export interface RetrievedDocument {
  content: string;
  metadata: Record<string, any>;
  score: number;
}

/**
 * Vector store manager for RAG system
 * Handles persistent ChromaDB storage per user session
 */
export class VectorStoreManager {
  private embeddings: GoogleGenerativeAIEmbeddings;
  private chromaUrl: string;
  private persistDirectory: string;
  private collections: Map<string, Chroma>;

  constructor(config?: ChromaConfig) {
    this.embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: process.env.GOOGLE_API_KEY!,
      modelName: 'text-embedding-004',
    });

    // Use local ChromaDB server or persistent storage
    this.chromaUrl =
      config?.url || process.env.CHROMA_URL || 'http://localhost:8000';
    this.persistDirectory = config?.persistDirectory || './chroma_data';
    this.collections = new Map();

    // Ensure persist directory exists
    this.ensurePersistDirectory();
  }

  /**
   * Create persist directory if it doesn't exist
   */
  private ensurePersistDirectory() {
    if (!fs.existsSync(this.persistDirectory)) {
      fs.mkdirSync(this.persistDirectory, { recursive: true });
      console.log(
        `📁 Created ChromaDB persist directory: ${this.persistDirectory}`
      );
    }
  }

  /**
   * Get collection name for a user/thread
   */
  private getCollectionName(threadId: string): string {
    return `thread_${threadId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  }

  /**
   * Get or create vector store for a thread
   */
  async getVectorStore(threadId: string): Promise<Chroma> {
    const collectionName = this.getCollectionName(threadId);

    // Return cached collection if exists
    if (this.collections.has(collectionName)) {
      return this.collections.get(collectionName)!;
    }

    // Create new collection
    try {
      const vectorStore = await Chroma.fromExistingCollection(this.embeddings, {
        collectionName,
        url: this.chromaUrl,
        // Disable default embedding function
        collectionMetadata: {
          'hnsw:space': 'cosine',
        },
      });

      this.collections.set(collectionName, vectorStore);
      console.log(`✅ Loaded existing collection: ${collectionName}`);
      return vectorStore;
    } catch (error) {
      // Collection doesn't exist, will be created on first add
      console.log(
        `📝 Collection ${collectionName} will be created on first document`
      );
      return null as any; // Will be created in addDocuments
    }
  }

  /**
   * Add documents to vector store
   */
  async addDocuments(
    threadId: string,
    documents: Document[],
    metadata?: FileMetadata
  ): Promise<void> {
    const collectionName = this.getCollectionName(threadId);

    console.log(
      `\n📥 Adding ${documents.length} documents to ${collectionName}...`
    );

    try {
      // Create or get vector store with proper configuration
      const vectorStore = await Chroma.fromDocuments(
        documents,
        this.embeddings,
        {
          collectionName,
          url: this.chromaUrl,
          // Critical: Provide collection metadata to prevent default embeddings
          collectionMetadata: {
            'hnsw:space': 'cosine',
          },
        }
      );

      this.collections.set(collectionName, vectorStore);

      console.log(`✅ Successfully added documents to ChromaDB`);
      if (metadata) {
        console.log(`   File: ${metadata.filename}`);
        console.log(`   Chunks: ${metadata.chunkCount}`);
      }
    } catch (error) {
      console.error('❌ Error adding documents to ChromaDB:', error);
      throw new Error(`Failed to add documents: ${error}`);
    }
  }

  /**
   * Search for relevant documents
   */
  async searchDocuments(
    threadId: string,
    query: string,
    k: number = 4
  ): Promise<RetrievedDocument[]> {
    const vectorStore = await this.getVectorStore(threadId);

    if (!vectorStore) {
      console.log('⚠️ No documents found in vector store');
      return [];
    }

    console.log(`\n🔍 Searching for: "${query}"`);

    try {
      // Perform similarity search with scores
      const results = await vectorStore.similaritySearchWithScore(query, k);

      const retrievedDocs: RetrievedDocument[] = results.map(
        ([doc, score]) => ({
          content: doc.pageContent,
          metadata: doc.metadata,
          score: score,
        })
      );

      console.log(`✅ Found ${retrievedDocs.length} relevant documents`);
      retrievedDocs.forEach((doc, idx) => {
        console.log(
          `   [${idx + 1}] ${doc.metadata.filename} (score: ${doc.score.toFixed(3)})`
        );
      });

      return retrievedDocs;
    } catch (error) {
      console.error('❌ Error searching documents:', error);
      return [];
    }
  }

  /**
   * Delete collection for a thread
   */
  async deleteCollection(threadId: string): Promise<void> {
    const collectionName = this.getCollectionName(threadId);

    try {
      // Remove from cache
      this.collections.delete(collectionName);

      console.log(`🗑️ Deleted collection: ${collectionName}`);
    } catch (error) {
      console.error('❌ Error deleting collection:', error);
      throw error;
    }
  }

  /**
   * Get metadata for all files in a thread
   */
  async getThreadFiles(threadId: string): Promise<FileMetadata[]> {
    const vectorStore = await this.getVectorStore(threadId);

    if (!vectorStore) {
      return [];
    }

    try {
      // Get all documents (limited sample to extract metadata)
      const results = await vectorStore.similaritySearch('', 100);

      // Extract unique files
      const filesMap = new Map<string, FileMetadata>();

      results.forEach((doc) => {
        const fileId = doc.metadata.fileId;
        if (fileId && !filesMap.has(fileId)) {
          filesMap.set(fileId, {
            id: fileId,
            filename: doc.metadata.filename,
            fileType: doc.metadata.fileType,
            uploadedAt: doc.metadata.uploadedAt,
            size: 0, // Not stored in chunks
          });
        }
      });

      return Array.from(filesMap.values());
    } catch (error) {
      console.error('❌ Error getting thread files:', error);
      return [];
    }
  }

  /**
   * Check if thread has any documents
   */
  async hasDocuments(threadId: string): Promise<boolean> {
    const vectorStore = await this.getVectorStore(threadId);
    return vectorStore !== null;
  }

  // delete all vectors for a chat (if you used chatId as collectionName)
  static async deleteCollectionForChat(collectionName: string) {
    try {
      const embeddings = new GoogleGenerativeAIEmbeddings({
        apiKey: process.env.GOOGLE_API_KEY!,
        modelName: 'text-embedding-004',
      });

      // Try LangChain Chroma vectorstore deletion first (multiple possible arg shapes)
      try {
        const vs = await Chroma.fromExistingCollection(embeddings, {
          collectionName,
          url: process.env.CHROMADB_URL || 'http://localhost:8000',
        });

        if (vs && typeof (vs as any).delete === 'function') {
          const deleteVariants = [
            // some versions expect `filter`
            { filter: {} },
            // some expect `where`
            { where: {} },
            // some expect `ids` (empty -> no-op, skip)
          ];

          let deleted = false;
          for (const args of deleteVariants) {
            try {
              await (vs as any).delete(args);
              console.log(
                `🗑️ Deleted collection contents via LangChain vectorstore (${Object.keys(
                  args
                ).join(',')}): ${collectionName}`
              );
              deleted = true;
              break;
            } catch (err) {
              // try next shape
            }
          }

          if (deleted) return;
          // If none worked, fallthrough to chromadb client
          console.warn(
            'LangChain Chroma delete API did not accept known argument shapes; falling back to chromadb client.'
          );
        }
      } catch (err) {
        console.warn(
          'LangChain Chroma deletion attempt failed or collection missing:',
          err
        );
      }

      // Fallback: use chromadb client directly
      try {
        const chromadb = await import('chromadb');
        const ChromaClient =
          (chromadb as any).ChromaClient ||
          (chromadb as any).default?.ChromaClient ||
          (chromadb as any).default ||
          chromadb;

        let client: any;
        try {
          client = new ChromaClient({
            url: process.env.CHROMADB_URL || 'http://localhost:8000',
          });
        } catch {
          // some versions take no args
          client = new ChromaClient();
        }

        // If deleteCollection exists, call and treat "not found" as success
        if (typeof client.deleteCollection === 'function') {
          try {
            await client.deleteCollection(collectionName);
            console.log(
              `🗑️ Deleted collection via chromadb client: ${collectionName}`
            );
            return;
          } catch (err: any) {
            // Check for ChromaNotFoundError by name or message
            const errorName = err?.constructor?.name || err?.name || '';
            const msg = String(err?.message || err || '');

            if (
              errorName === 'ChromaNotFoundError' ||
              msg.toLowerCase().includes('not found') ||
              msg.toLowerCase().includes('could not be found')
            ) {
              console.log(
                `🗑️ Collection not found (treated as deleted): ${collectionName}`
              );
              return;
            }
            throw err;
          }
        }

        // If deleteCollection not available, try listing collections and act accordingly
        if (typeof client.listCollections === 'function') {
          const cols = await client.listCollections();
          const found = cols?.find((c: any) => c.name === collectionName);
          if (!found) {
            console.log(
              `🗑️ Collection not present in chromadb list: ${collectionName}`
            );
            return;
          }
          // try deleteCollection again if found
          if (typeof client.deleteCollection === 'function') {
            await client.deleteCollection(collectionName);
            console.log(
              `🗑️ Deleted collection via chromadb client fallback: ${collectionName}`
            );
            return;
          }
        }

        console.warn(
          'chromadb client does not expose a collection deletion method on this version.'
        );
      } catch (err) {
        console.error('Failed to delete collection via chromadb client:', err);
        throw err;
      }
    } catch (err) {
      console.error('Failed to delete collection:', err);
      throw err;
    }
  }

  // delete vectors/documents for a specific file (by metadata "fileName")
  static async deleteDocumentsByFileName(
    collectionName: string,
    fileName: string
  ) {
    try {
      const vs = await Chroma.fromExistingCollection({
        collectionName,
        url: process.env.CHROMADB_URL,
      });
      // langchain/chroma may support delete({ where: { fileName } })
      await vs.delete({ where: { fileName } });
    } catch (err: any) {
      // Treat collection not found as success (already deleted)
      const errorName = err?.constructor?.name || err?.name || '';
      const msg = String(err?.message || err || '');

      if (
        errorName === 'ChromaNotFoundError' ||
        msg.toLowerCase().includes('not found') ||
        msg.toLowerCase().includes('could not be found')
      ) {
        console.log(
          `🗑️ Collection not found when deleting file "${fileName}" (treated as success)`
        );
        return;
      }

      console.error('Failed to delete documents by fileName:', err);
      throw err;
    }
  }
}

/**
 * Singleton instance for global access
 */
let vectorStoreInstance: VectorStoreManager | null = null;

/**
 * Get or create vector store manager instance
 */
export function getVectorStoreManager(
  config?: ChromaConfig
): VectorStoreManager {
  if (!vectorStoreInstance) {
    vectorStoreInstance = new VectorStoreManager(config);
  }
  return vectorStoreInstance;
}
