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
      // Create or get vector store
      const vectorStore = await Chroma.fromDocuments(
        documents,
        this.embeddings,
        {
          collectionName,
          url: this.chromaUrl,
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
