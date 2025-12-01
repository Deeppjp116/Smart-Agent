// /media/deep/D18/Projects/agent_langgraph/components/FileUploadSection.tsx
'use client';
import { Button } from '@/components/ui/button';
import { UploadIcon, FileTextIcon, Cross2Icon } from '@radix-ui/react-icons';

import { useState, useRef, useEffect } from 'react';

function FileUploadSection({
  currentChatId,
}: {
  currentChatId: string | null;
}) {
  const [uploadedFiles, setUploadedFiles] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch files when chat changes
  useEffect(() => {
    if (currentChatId) {
      fetchFiles();
    } else {
      setUploadedFiles([]);
    }
  }, [currentChatId]);

  const fetchFiles = async () => {
    if (!currentChatId) return;

    try {
      const response = await fetch(`/api/files/${currentChatId}`);
      const data = await response.json();

      if (data.success) {
        setUploadedFiles(data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch files:', err);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentChatId) return;

    setIsUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('chatId', currentChatId);

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();

      if (data.success) {
        await fetchFiles();
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      } else {
        setError(data.error || 'Upload failed');
      }
    } catch (err) {
      setError('Failed to upload file');
      console.error('Upload error:', err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteFile = async (fileName: string) => {
    if (!currentChatId) return;

    try {
      const url = `/api/files/${currentChatId}?file=${encodeURIComponent(fileName)}`;
      const response = await fetch(url, { method: 'DELETE' });

      const data = await response.json();

      if (data.success) {
        await fetchFiles();
      }
    } catch (err) {
      console.error('Failed to delete files:', err);
    }
  };

  if (!currentChatId) {
    return (
      <div className='p-4 border-t border-gray-200/50 bg-gray-50/50'>
        <div className='text-center text-sm text-gray-400 py-4'>
          Select or create a chat to upload files
        </div>
      </div>
    );
  }

  return (
    <div className='border-t border-gray-200/50 bg-white/50 backdrop-blur-sm'>
      {/* Upload Button */}
      <div className='p-4'>
        <input
          ref={fileInputRef}
          type='file'
          className='hidden'
          accept='.pdf,.docx,.txt,.md,.csv'
          onChange={handleFileSelect}
          disabled={isUploading}
        />
        <Button
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className='w-full bg-blue-500 hover:bg-blue-600 text-white border-0 shadow-sm hover:shadow transition-all duration-200'
        >
          {isUploading ? (
            <>
              <div className='mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent' />
              Uploading...
            </>
          ) : (
            <>
              <UploadIcon className='mr-2 h-4 w-4' />
              Upload File
            </>
          )}
        </Button>

        {error && (
          <div className='mt-2 text-xs text-red-500 text-center'>{error}</div>
        )}

        <div className='mt-2 text-xs text-gray-400 text-center'>
          PDF, DOCX, TXT, MD, CSV (Max 10MB)
        </div>
      </div>

      {/* Uploaded Files List */}
      {uploadedFiles.length > 0 && (
        <div className='px-4 pb-4 max-h-48 overflow-y-auto space-y-2'>
          <div className='text-xs font-medium text-gray-500 mb-2'>
            Uploaded Files ({uploadedFiles.length})
          </div>
          {uploadedFiles.map((file, index) => (
            <div
              key={index}
              className='group flex items-center justify-between gap-2 p-2 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors'
            >
              <div className='flex items-center gap-2 flex-1 min-w-0'>
                <FileTextIcon className='h-4 w-4 text-gray-400 flex-shrink-0' />
                <span className='text-xs text-gray-700 truncate'>
                  {file.filename || file.name || 'Untitled'}
                </span>
              </div>
              <Button
                variant='ghost'
                size='icon'
                className='opacity-0 group-hover:opacity-100 h-6 w-6 flex-shrink-0'
                onClick={() => handleDeleteFile(file.filename || file.name)}
              >
                <Cross2Icon className='h-3 w-3 text-gray-400 hover:text-red-500' />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export default FileUploadSection;
