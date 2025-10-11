// components/helper/formatTerminalOutput.ts

export function formatTerminalOutput(
  tool: string,
  input: unknown,
  output: string,
  nlpOutput?: string
): string {
  const inputStr =
    typeof input === 'string' ? input : JSON.stringify(input, null, 2);

  const outputStr = output || 'Processing...';

  // Create collapsible terminal output
  return `
    <div class="my-4 rounded-lg overflow-hidden border border-gray-200 bg-white shadow-sm">
      <!-- Tool Header -->
      <div class="bg-gradient-to-r from-blue-50 to-indigo-50 px-4 py-3 border-b border-gray-200">
        <div class="flex items-center gap-2">
          <span class="text-xl">🔧</span>
          <span class="font-semibold text-gray-800">Tool: ${tool}</span>
        </div>
      </div>

      <!-- NLP Response (Main Content) -->
      ${
        nlpOutput
          ? `
      <div class="px-4 py-4 bg-white">
        <div class="prose prose-sm max-w-none">
          ${formatMarkdown(nlpOutput)}
        </div>
      </div>
      `
          : ''
      }

      <!-- Collapsible API Response -->
      <details class="group border-t border-gray-200">
        <summary class="px-4 py-3 bg-gray-50 cursor-pointer hover:bg-gray-100 transition-colors flex items-center justify-between">
          <span class="font-medium text-gray-700 flex items-center gap-2">
            <span class="text-sm">📋</span>
            View API Response
          </span>
          <svg class="w-5 h-5 text-gray-500 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path>
          </svg>
        </summary>
        
        <div class="bg-[#1e1e1e] text-gray-100">
          <!-- Input Section -->
          <div class="border-b border-gray-700 px-4 py-3">
            <div class="text-xs font-semibold text-gray-400 mb-2">$ Input</div>
            <pre class="text-sm overflow-x-auto"><code class="text-green-400">${escapeHtml(inputStr)}</code></pre>
          </div>
          
          <!-- Output Section -->
          <div class="px-4 py-3">
            <div class="text-xs font-semibold text-gray-400 mb-2">$ Output</div>
            <pre class="text-sm overflow-x-auto"><code class="text-blue-300">${escapeHtml(outputStr)}</code></pre>
          </div>
        </div>
      </details>
    </div>
  `;
}

// Helper function to format markdown-like text
function formatMarkdown(text: string): string {
  return (
    text
      // Bold text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      // Italic text
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      // Line breaks
      .replace(/\n\n/g, '</p><p class="mt-3">')
      .replace(/\n/g, '<br>')
      // Wrap in paragraph
      .replace(/^(.+)$/, '<p>$1</p>')
  );
}

// Helper function to escape HTML
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
