// app/api/files/[chatId]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getThreadFiles, clearThreadFiles } from '@/lib/rag/ragLanggraph';
import { auth } from '@clerk/nextjs/server';

/**
 * GET /api/files/:chatId
 * Get all files for a thread (with Clerk authentication)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { chatId: string } }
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

    const chatId = params.chatId;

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
  { params }: { params: { chatId: string } }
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

    const chatId = params.chatId;

    if (!chatId) {
      return NextResponse.json(
        { success: false, error: 'chatId is required' },
        { status: 400 }
      );
    }

    console.log(`🗑️ Deleting files for chat ${chatId} (user: ${userId})`);

    await clearThreadFiles(chatId);

    return NextResponse.json({
      success: true,
      message: 'All files deleted successfully',
    });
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
