'use client';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useState } from 'react';
import { ChevronDown, ChevronUp, Wrench } from 'lucide-react';

interface ToolCall {
  name: string;
  input: string;
  output: string;
}

const MessageBubble = ({
  content,
  isUser = false,
}: {
  content: string;
  isUser?: boolean;
}) => {
  const [expandedTools, setExpandedTools] = useState<Set<number>>(new Set());

  // Extract tool calls from HTML and clean content
  const parseContent = (text: string) => {
    const toolCalls: ToolCall[] = [];
    let cleanedContent = text;

    // Extract tool name
    const toolNameMatch = text.match(/Tool:\s*(\w+)/);

    // Extract input - handle escaped quotes
    const inputMatch = text.match(/"input":\s*"({[^}]+})"/);

    // Extract output
    const outputMatch = text.match(/<code class="text-blue-300">(.*?)<\/code>/);

    if (toolNameMatch && inputMatch) {
      // Unescape the JSON string
      const unescapedInput = inputMatch[1].replace(/\\/g, '');

      toolCalls.push({
        name: toolNameMatch[1],
        input: unescapedInput,
        output: outputMatch ? outputMatch[1].trim() : 'Processing...',
      });
    }

    // Remove everything before the actual response text
    // Find the last occurrence of </div> and take everything after
    const lastDivIndex = text.lastIndexOf('</div>');
    if (lastDivIndex !== -1) {
      cleanedContent = text.substring(lastDivIndex + 6).trim();
    }

    // Remove any remaining HTML tags
    cleanedContent = cleanedContent.replace(/<[^>]*>/g, '').trim();

    return { toolCalls, cleanedContent };
  };

  const { toolCalls, cleanedContent } = parseContent(content);

  const toggleTool = (index: number) => {
    setExpandedTools((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(index)) {
        newSet.delete(index);
      } else {
        newSet.add(index);
      }
      return newSet;
    });
  };

  const formatJSON = (jsonString: string) => {
    try {
      const parsed = JSON.parse(jsonString);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return jsonString;
    }
  };

  return (
    <div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} animate-in fade-in-0`}
    >
      <div className='max-w-[85%] space-y-2'>
        {/* Tool Calls Display */}
        {!isUser && toolCalls.length > 0 && (
          <div className='space-y-2'>
            {toolCalls.map((tool, index) => (
              <div
                key={index}
                className='rounded-lg border border-blue-200 bg-blue-50/50 overflow-hidden shadow-sm'
              >
                <div
                  className='flex items-center justify-between px-3 py-2 bg-blue-100/50 cursor-pointer hover:bg-blue-100/70 transition-colors'
                  onClick={() => toggleTool(index)}
                >
                  <div className='flex items-center gap-2'>
                    <Wrench className='h-4 w-4 text-blue-600' />
                    <span className='text-sm font-semibold text-blue-900'>
                      Tool: {tool.name}
                    </span>
                  </div>
                  {expandedTools.has(index) ? (
                    <ChevronUp className='h-4 w-4 text-blue-600' />
                  ) : (
                    <ChevronDown className='h-4 w-4 text-blue-600' />
                  )}
                </div>

                {expandedTools.has(index) && (
                  <div className='p-3 space-y-3 bg-white'>
                    {/* Parameters */}
                    <div>
                      <div className='text-xs font-semibold text-gray-500 mb-1.5 flex items-center gap-1'>
                        <span>📥</span> Parameters
                      </div>
                      <div className='bg-gray-900 rounded-md p-2 overflow-x-auto'>
                        <pre className='text-xs text-green-400 font-mono'>
                          {formatJSON(tool.input)}
                        </pre>
                      </div>
                    </div>

                    {/* Response */}
                    <div>
                      <div className='text-xs font-semibold text-gray-500 mb-1.5 flex items-center gap-1'>
                        <span>📤</span> Response
                      </div>
                      <div className='bg-gray-900 rounded-md p-2 overflow-x-auto'>
                        <pre className='text-xs text-blue-300 font-mono'>
                          {tool.output !== 'Processing...'
                            ? tool.output
                            : 'Processing...'}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Message Bubble */}
        {cleanedContent && (
          <div
            className={`rounded-2xl px-4 py-3 shadow-sm ${
              isUser
                ? 'bg-blue-600 text-white rounded-br-none'
                : 'bg-white text-gray-900 rounded-bl-none ring-1 ring-inset ring-gray-200'
            }`}
          >
            {isUser ? (
              <p className='whitespace-pre-wrap break-words'>
                {cleanedContent}
              </p>
            ) : (
              <div className='prose prose-sm max-w-none dark:prose-invert'>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    code: ({ inline, className, children, ...props }: any) => {
                      return !inline ? (
                        <code className={`${className} block`} {...props}>
                          {children}
                        </code>
                      ) : (
                        <code
                          className='bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded text-sm font-mono text-red-600'
                          {...props}
                        >
                          {children}
                        </code>
                      );
                    },
                    pre: ({ children, ...props }) => (
                      <pre
                        className='bg-gray-900 text-gray-100 rounded-lg p-4 overflow-x-auto'
                        {...props}
                      >
                        {children}
                      </pre>
                    ),
                    p: ({ children, ...props }) => (
                      <p className='mb-2 last:mb-0' {...props}>
                        {children}
                      </p>
                    ),
                    ul: ({ children, ...props }) => (
                      <ul
                        className='list-disc list-inside mb-2 space-y-1'
                        {...props}
                      >
                        {children}
                      </ul>
                    ),
                    ol: ({ children, ...props }) => (
                      <ol
                        className='list-decimal list-inside mb-2 space-y-1'
                        {...props}
                      >
                        {children}
                      </ol>
                    ),
                    a: ({ children, href, ...props }) => (
                      <a
                        href={href}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='text-blue-600 hover:underline'
                        {...props}
                      >
                        {children}
                      </a>
                    ),
                    blockquote: ({ children, ...props }) => (
                      <blockquote
                        className='border-l-4 border-gray-300 pl-4 italic my-2'
                        {...props}
                      >
                        {children}
                      </blockquote>
                    ),
                    table: ({ children, ...props }) => (
                      <div className='overflow-x-auto my-2'>
                        <table
                          className='min-w-full divide-y divide-gray-300'
                          {...props}
                        >
                          {children}
                        </table>
                      </div>
                    ),
                    th: ({ children, ...props }) => (
                      <th
                        className='px-3 py-2 text-left text-sm font-semibold bg-gray-50'
                        {...props}
                      >
                        {children}
                      </th>
                    ),
                    td: ({ children, ...props }) => (
                      <td
                        className='px-3 py-2 text-sm border-t border-gray-200'
                        {...props}
                      >
                        {children}
                      </td>
                    ),
                  }}
                >
                  {cleanedContent}
                </ReactMarkdown>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MessageBubble;
