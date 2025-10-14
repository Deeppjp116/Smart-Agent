import { Document } from '@langchain/core/documents';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import mammoth from 'mammoth';
import { UTApi } from 'uploadthing/server';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

// The line setting GlobalWorkerOptions.workerSrc has been REMOVED.

/**
 * Supported file formats for RAG ingestion
 */
export enum FileType {
  PDF = 'pdf',
  DOCX = 'docx',
  TXT = 'txt',
  MD = 'md',
  CSV = 'csv',
}

/**
 * File metadata structure
 */
export interface FileMetadata {
  id: string;
  filename: string;
  fileType: FileType;
  uploadedAt: string;
  size: number;
  chunkCount?: number;
  url?: string; // UploadThing file URL
}

/**
 * Extracted file content with metadata
 */
export interface ExtractedFile {
  content: string;
  metadata: FileMetadata;
}

/**
 * Multi-format file processor with UploadThing integration
 */
export class FileProcessor {
  private static utapi = new UTApi();

  /**
   * Main entry point - processes uploaded file from UploadThing
   */
  static async processFile(
    file: File | Buffer,
    filename: string,
    fileUrl?: string
  ): Promise<ExtractedFile> {
    const fileType = this.detectFileType(filename);
    const size =
      file instanceof File ? file.size : Buffer.byteLength(file as Buffer);

    const metadata: FileMetadata = {
      id: this.generateFileId(),
      filename,
      fileType,
      uploadedAt: new Date().toISOString(),
      size,
      url: fileUrl,
    };

    let content = '';

    // Convert File to Buffer if needed
    const buffer =
      file instanceof File
        ? Buffer.from(await file.arrayBuffer())
        : (file as Buffer);

    switch (fileType) {
      case FileType.PDF:
        content = await this.extractPDF(buffer);
        break;
      case FileType.DOCX:
        content = await this.extractDOCX(buffer);
        break;
      case FileType.TXT:
      case FileType.MD:
      case FileType.CSV:
        content = await this.extractText(buffer);
        break;
      default:
        throw new Error(`Unsupported file type: ${fileType}`);
    }

    return { content, metadata };
  }

  /**
   * Process file from UploadThing URL
   */
  static async processFileFromUrl(
    fileUrl: string,
    filename: string
  ): Promise<ExtractedFile> {
    console.log(`📥 Fetching file from UploadThing: ${filename}`);

    const response = await fetch(fileUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch file from URL: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    return this.processFile(buffer, filename, fileUrl);
  }

  /**
   * Extract text from PDF using pdf.js
   */
  private static async extractPDF(buffer: Buffer): Promise<string> {
    try {
      const data = new Uint8Array(buffer);

      // SOLUTION: Pass an object to getDocument with disableWorker set to true.
      const loadingTask = pdfjsLib.getDocument({
        data,
        disableWorker: true,
      });
      const pdf = await loadingTask.promise;

      let fullText = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item) => item.str).join(' ');
        fullText += pageText + '\n';
      }

      return fullText.trim();
    } catch (err) {
      console.error('❌ Error extracting PDF with PDF.js:', err);
      throw new Error(
        'Failed to extract text from PDF. Check server logs for details.'
      );
    }
  }

  /**
   * Extract text from DOCX using Mammoth
   */
  /**
   * Extract text from DOCX using Mammoth
   */
  private static async extractDOCX(buffer: Buffer): Promise<string> {
    try {
      console.log(`[DEBUG] Buffer size being passed to mammoth: ${buffer.length} bytes`);

      const result = await mammoth.extractRawText({ buffer });
      return result.value.trim();
    } catch (error: any) {
      // Check for the specific ZIP error to provide a better message
      if (error.message.includes("Can't find end of central directory")) {
        console.error(
          '❌ DOCX Processing Error: The file is likely a .doc file, corrupted, or not a valid .docx ZIP archive.'
        );
        throw new Error(


          'Invalid file format. Please ensure the file is a modern .docx document and not an old .doc file.'
        );
      }
      // Re-throw any other unexpected errors
      console.error(
        '❌ An unexpected error occurred during DOCX extraction:',
        error
      );
      throw error;
    }
  }

  /**
   * Extract text from plain text files
   */
  private static async extractText(buffer: Buffer): Promise<string> {
    return buffer.toString('utf-8').trim();
  }

  /**
   * Detect file type from extension
   */
  private static detectFileType(filename: string): FileType {
    const ext = filename.split('.').pop()?.toLowerCase();
    if (ext && Object.values(FileType).includes(ext as FileType)) {
      return ext as FileType;
    }
    throw new Error(`Unsupported file extension: ${ext}`);
  }

  /**
   * Generate unique file ID
   */
  private static generateFileId(): string {
    return `file_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Delete file from UploadThing
   */
  static async deleteFile(fileKey: string): Promise<void> {
    try {
      await this.utapi.deleteFiles(fileKey);
      console.log(`🗑️ Deleted file from UploadThing: ${fileKey}`);
    } catch (error) {
      console.error(`❌ Failed to delete file: ${fileKey}`, error);
      throw error;
    }
  }

  /**
   * List uploaded files from UploadThing
   */
  static async listFiles(): Promise<any[]> {
    try {
      const files = await this.utapi.listFiles();
      return files.files ?? [];
    } catch (error) {
      console.error('❌ Failed to list files:', error);
      throw error;
    }
  }
}

/**
 * Document chunking and embedding pipeline
 */
export class DocumentChunker {
  private splitter: RecursiveCharacterTextSplitter;
  private embeddings: GoogleGenerativeAIEmbeddings;

  constructor() {
    this.splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
      separators: ['\n\n', '\n', '. ', ' ', ''],
    });

    this.embeddings = new GoogleGenerativeAIEmbeddings({
      apiKey: process.env.GOOGLE_API_KEY ?? '',
      modelName: 'text-embedding-004',
    });
  }

  async chunkDocument(extractedFile: ExtractedFile): Promise<Document[]> {
    const chunks = await this.splitter.createDocuments(
      [extractedFile.content],
      [
        {
          fileId: extractedFile.metadata.id,
          filename: extractedFile.metadata.filename,
          fileType: extractedFile.metadata.fileType,
          uploadedAt: extractedFile.metadata.uploadedAt,
          fileUrl: extractedFile.metadata.url,
        },
      ]
    );

    console.log(
      `📄 Created ${chunks.length} chunks from ${extractedFile.metadata.filename}`
    );
    return chunks;
  }

  async embedDocuments(documents: Document[]): Promise<number[][]> {
    const texts = documents.map((doc) => doc.pageContent);
    return this.embeddings.embedDocuments(texts);
  }

  async embedQuery(query: string): Promise<number[]> {
    return this.embeddings.embedQuery(query);
  }
}

/**
 * Citation formatter for RAG responses
 */
export class CitationFormatter {
  static formatContextWithCitations(
    retrievedDocs: Array<{
      content: string;
      metadata: Record<string, any>;
      score: number;
    }>
  ): string {
    if (!retrievedDocs.length) return '';

    const sourcesSection = retrievedDocs
      .map((doc, idx) => {
        const filename = doc.metadata.filename ?? 'Unknown file';
        const preview = doc.content.substring(0, 150).trim() + '...';
        const fileUrl = doc.metadata.fileUrl
          ? `\n   🔗 ${doc.metadata.fileUrl}`
          : '';
        return `[${idx + 1}] **${filename}**\n   "${preview}"${fileUrl}`;
      })
      .join('\n\n');

    return `📄 **Relevant Sources:**\n\n${sourcesSection}\n\n---\n\n`;
  }

  static addSourceFooter(
    response: string,
    retrievedDocs: Array<{ metadata: Record<string, any> }>
  ): string {
    const uniqueFiles = [
      ...new Set(retrievedDocs.map((d) => d.metadata.filename).filter(Boolean)),
    ];
    if (!uniqueFiles.length) return response;

    const footer = `\n\n📚 **Sources Used:** ${uniqueFiles.join(', ')}`;
    return response + footer;
  }
}

/**
 * Complete file ingestion pipeline with UploadThing
 */
export class FileIngestionPipeline {
  private chunker: DocumentChunker;

  constructor() {
    this.chunker = new DocumentChunker();
  }

  async ingestFile(
    file: File | Buffer,
    filename: string,
    fileUrl?: string
  ): Promise<{
    documents: Document[];
    metadata: FileMetadata;
  }> {
    console.log(`\n🔄 Starting ingestion for: ${filename}`);

    const extractedFile = await FileProcessor.processFile(
      file,
      filename,
      fileUrl
    );
    console.log(`✅ Extracted ${extractedFile.content.length} characters`);

    const documents = await this.chunker.chunkDocument(extractedFile);
    extractedFile.metadata.chunkCount = documents.length;

    console.log(`✅ File ingestion complete: ${filename}`);

    return { documents, metadata: extractedFile.metadata };
  }

  async ingestFileFromUrl(
    fileUrl: string,
    filename: string
  ): Promise<{
    documents: Document[];
    metadata: FileMetadata;
  }> {
    console.log(`\n🔄 Starting ingestion from URL: ${filename}`);

    const extractedFile = await FileProcessor.processFileFromUrl(
      fileUrl,
      filename
    );
    console.log(`✅ Extracted ${extractedFile.content.length} characters`);

    const documents = await this.chunker.chunkDocument(extractedFile);
    extractedFile.metadata.chunkCount = documents.length;

    console.log(`✅ File ingestion complete: ${filename}`);

    return { documents, metadata: extractedFile.metadata };
  }
}
