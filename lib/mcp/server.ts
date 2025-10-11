// lib/mcp/server.ts

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

const SumToolSchema = z.object({
  a: z.number().describe('First number to add'),
  b: z.number().describe('Second number to add'),
});

const FetchWebContentSchema = z.object({
  url: z.string().url().describe('The URL to fetch content from'),
});

const SearchWebSchema = z.object({
  query: z.string().describe('Search query'),
});

// Tool implementations
const tools = {
  sum: {
    schema: SumToolSchema,
    handler: async (args: { a: number; b: number }) => {
      const result = args.a + args.b;
      return {
        content: [
          {
            type: 'text' as const,
            text: `The sum of ${args.a} and ${args.b} is ${result}`,
          },
        ],
      };
    },
    description: 'Add two numbers together and return the result',
  },
  fetch_web_content: {
    schema: FetchWebContentSchema,
    handler: async (args: { url: string }) => {
      try {
        console.log('🌐 Fetching:', args.url);
        const response = await fetch(args.url);
        const text = await response.text();

        return {
          content: [
            {
              type: 'text' as const,
              text: `Content from ${args.url}:\n\n${text.slice(0, 5000)}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error fetching ${args.url}: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    },
    description: 'Fetches content from a given URL',
  },
  search_web: {
    schema: SearchWebSchema,
    handler: async (args: { query: string }) => {
      try {
        console.log('🔍 Searching:', args.query);

        const braveApiKey = process.env.BRAVE_API_KEY;
        if (!braveApiKey) {
          return {
            content: [
              {
                type: 'text' as const,
                text: 'Error: BRAVE_API_KEY not configured',
              },
            ],
            isError: true,
          };
        }

        const braveResponse = await fetch(
          `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(args.query)}`,
          {
            headers: {
              'X-Subscription-Token': braveApiKey,
            },
          }
        );

        if (!braveResponse.ok) {
          throw new Error(`Brave API error: ${braveResponse.status}`);
        }

        const data = await braveResponse.json();
        const results = data.web?.results?.slice(0, 5) || [];

        const formattedResults = results
          .map((r: any) => `📄 ${r.title}\n${r.description}\n🔗 ${r.url}`)
          .join('\n\n');

        return {
          content: [
            {
              type: 'text' as const,
              text: `Search results for "${args.query}":\n\n${formattedResults || 'No results found'}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error searching: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    },
    description: 'Searches the web using Brave Search API',
  },
};

// Global MCP server instance (singleton for Next.js)
let mcpServer: Server | null = null;

/**
 * Create MCP Server (singleton pattern for Next.js)
 */
export function createMCPServer(): Server {
  // Return existing server if already created
  if (mcpServer) {
    console.log('♻️ Reusing existing MCP Server instance');
    return mcpServer;
  }

  console.log('🏗️ Creating new MCP Server...');

  const server = new Server(
    {
      name: 'nextjs-agent-tools',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // ✅ FIXED: Use ListToolsRequestSchema instead of object
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    console.log('📋 Tools list requested');

    return {
      tools: Object.entries(tools).map(([name, tool]) => ({
        name,
        description: tool.description,
        inputSchema: {
          type: 'object',
          properties: Object.entries(tool.schema.shape).reduce(
            (acc, [key, value]) => {
              const zodType = (value as any)._def.typeName;
              acc[key] = {
                type: zodType === 'ZodNumber' ? 'number' : 'string',
                description: (value as any)._def.description || '',
              };
              return acc;
            },
            {} as Record<string, any>
          ),
          required: Object.keys(tool.schema.shape),
        },
      })),
    };
  });

  // ✅ FIXED: Use CallToolRequestSchema instead of object
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    console.log('🔧 Tool called:', name, 'with args:', args);

    const tool = tools[name as keyof typeof tools];
    if (!tool) {
      throw new Error(`Unknown tool: ${name}`);
    }

    try {
      // Validate arguments using Zod
      const validatedArgs = tool.schema.parse(args);

      // Execute tool
      const result = await tool.handler(validatedArgs as any);

      return result;
    } catch (error) {
      console.error('❌ Tool execution error:', error);

      return {
        content: [
          {
            type: 'text' as const,
            text: `Error: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
        isError: true,
      };
    }
  });

  mcpServer = server;
  console.log('✅ MCP Server created successfully');

  return server;
}

/**
 * Get available tools (for health check)
 */
export function getAvailableTools() {
  return Object.entries(tools).map(([name, tool]) => ({
    name,
    description: tool.description,
    schema: tool.schema.shape,
  }));
}

/**
 * Reset server instance (useful for testing/hot reload)
 */
export function resetMCPServer() {
  mcpServer = null;
  console.log('🔄 MCP Server instance reset');
}
