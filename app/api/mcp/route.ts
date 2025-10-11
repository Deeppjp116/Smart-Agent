// app/api/mcp/route.ts
// Simple HTTP JSON-RPC transport for MCP (no SDK dependencies)

/**
 * POST - Handle JSON-RPC requests
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();

    console.log('📥 MCP Request:', body.method);

    // Handle different JSON-RPC methods
    if (body.method === 'initialize') {
      console.log('🔌 Initialize request');
      return Response.json({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          protocolVersion: '2025-06-18',
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: 'nextjs-mcp-server',
            version: '1.0.0',
          },
        },
      });
    }

    if (body.method === 'tools/list') {
      console.log('📋 Tools list request');

      const tools = getToolsList();

      return Response.json({
        jsonrpc: '2.0',
        id: body.id,
        result: { tools },
      });
    }

    if (body.method === 'tools/call') {
      console.log('🔧 Tool call request:', body.params?.name);

      const { name, arguments: args } = body.params;
      const result = await callTool(name, args);

      return Response.json({
        jsonrpc: '2.0',
        id: body.id,
        result,
      });
    }

    // Unknown method
    console.warn('⚠️ Unknown method:', body.method);
    return Response.json(
      {
        jsonrpc: '2.0',
        id: body.id,
        error: {
          code: -32601,
          message: `Method not found: ${body.method}`,
        },
      },
      { status: 400 }
    );
  } catch (error) {
    console.error('❌ MCP Error:', error);
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : String(error),
        },
      },
      { status: 500 }
    );
  }
}

/**
 * Get tools list
 */
function getToolsList() {
  return [
    {
      name: 'sum',
      description: 'Add two numbers together and return the result',
      inputSchema: {
        type: 'object',
        properties: {
          a: { type: 'number', description: 'First number to add' },
          b: { type: 'number', description: 'Second number to add' },
        },
        required: ['a', 'b'],
      },
    },
    {
      name: 'fetch_web_content',
      description: 'Fetches content from a given URL',
      inputSchema: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'The URL to fetch content from',
          },
        },
        required: ['url'],
      },
    },
    {
      name: 'search_web',
      description: 'Searches the web using Brave Search API',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Search query',
          },
        },
        required: ['query'],
      },
    },
    {
      name: 'get_current_time',
      description: 'Gets the current date and time',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
  ];
}

/**
 * Execute a tool
 */
async function callTool(name: string, args: any) {
  console.log(`🔧 Executing tool: ${name}`, args);

  switch (name) {
    case 'sum': {
      const result = args.a + args.b;
      return {
        content: [
          {
            type: 'text',
            text: `The sum of ${args.a} and ${args.b} is ${result}`,
          },
        ],
      };
    }

    case 'fetch_web_content': {
      try {
        console.log('🌐 Fetching:', args.url);
        const response = await fetch(args.url);

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }

        const text = await response.text();

        return {
          content: [
            {
              type: 'text',
              text: `Content from ${args.url}:\n\n${text.slice(0, 5000)}${text.length > 5000 ? '...' : ''}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: 'text',
              text: `Error fetching ${args.url}: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }

    case 'search_web': {
      try {
        console.log('🔍 Searching:', args.query);

        const braveApiKey = process.env.BRAVE_API_KEY;
        if (!braveApiKey) {
          return {
            content: [
              {
                type: 'text',
                text: 'Error: BRAVE_API_KEY not configured in environment variables',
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

        if (results.length === 0) {
          return {
            content: [
              {
                type: 'text',
                text: `No results found for "${args.query}"`,
              },
            ],
          };
        }

        const formattedResults = results
          .map(
            (r: any, i: number) =>
              `${i + 1}. **${r.title}**\n   ${r.description}\n   🔗 ${r.url}`
          )
          .join('\n\n');

        return {
          content: [
            {
              type: 'text',
              text: `Search results for "${args.query}":\n\n${formattedResults}`,
            },
          ],
        };
      } catch (error) {
        return {
          content: [
            {
              type: 'text',
              text: `Error searching: ${error instanceof Error ? error.message : String(error)}`,
            },
          ],
          isError: true,
        };
      }
    }

    case 'get_current_time': {
      const now = new Date();
      return {
        content: [
          {
            type: 'text',
            text: `Current date and time: ${now.toISOString()}\nLocal: ${now.toLocaleString()}`,
          },
        ],
      };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
