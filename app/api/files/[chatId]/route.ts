// app/api/files/[chatId]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getThreadFiles, clearThreadFiles } from '@/lib/rag/ragLanggraph';
import { auth } from '@clerk/nextjs/server';
import { FileProcessor } from '@/lib/rag/fileProcessor';
import { VectorStoreManager } from '@/lib/rag/vectorStore';

/**
 * GET /api/files/:chatId
 * Get all files for a thread (with Clerk authentication)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ chatId: string }> }
) {
  try {
    // ✅ Authenticate user
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // ✅ Await params in Next.js 15
    const { chatId } = await params;

    if (!chatId) {
      return NextResponse.json(
        { success: false, error: 'chatId is required' },
        { status: 400 }
      );
    }

    console.log(`📁 Getting files for chat ${chatId} (user: ${userId})`);

    const files = await getThreadFiles(chatId);

    return NextResponse.json({
      success: true,
      data: files,
    });
  } catch (error) {
    console.error('❌ Get files error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get files',
      },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/files/:chatId
 * Delete all files for a thread (with Clerk authentication)
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ chatId: string }> }
) {
  try {
    // ✅ Authenticate user
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // ✅ Await params in Next.js 15
    const { chatId } = await params;

    if (!chatId) {
      return NextResponse.json(
        { success: false, error: 'chatId is required' },
        { status: 400 }
      );
    }

    const url = new URL(request.url);
    const fileName = url.searchParams.get('file'); // new

    console.log(`🗑️ Deleting files for chat ${chatId} (user: ${userId})`);

    if (fileName) {
      console.log(`🗑️ Deleting file ${fileName} for chat ${chatId}`);
      // delete file from UploadThing
      await FileProcessor.deleteFile(fileName);
      // delete vectors/documents associated with this file in Chroma
      await VectorStoreManager.deleteDocumentsByFileName(chatId, fileName);
    } else {
      await clearThreadFiles(chatId);
      // remove whole collection or all vectors for this chat
      await VectorStoreManager.deleteCollectionForChat(chatId);
    }

    return NextResponse.json({ success: true, message: 'Deleted' });
  } catch (error) {
    console.error('❌ Delete files error:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to delete files',
      },
      { status: 500 }
    );
  }
}
