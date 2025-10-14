import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { getMCPClient } from './client';

/**
 * Convert MCP JSON Schema to Zod schema
 */
function jsonSchemaToZod(jsonSchema: any): z.ZodTypeAny {
  const properties = jsonSchema.properties || {};
  const required = jsonSchema.required || [];

  const shape: Record<string, z.ZodTypeAny> = {};

  for (const [key, value] of Object.entries(properties) as [string, any][]) {
    let zodType: z.ZodTypeAny;

    switch (value.type) {
      case 'string':
        zodType = z.string();
        break;
      case 'number':
        zodType = z.number();
        break;
      case 'boolean':
        zodType = z.boolean();
        break;
      case 'array':
        zodType = z.array(z.any());
        break;
      case 'object':
        zodType = z.object({});
        break;
      default:
        zodType = z.any();
    }

    // Add description if available
    if (value.description) {
      zodType = zodType.describe(value.description);
    }

    // Make optional if not required
    if (!required.includes(key)) {
      zodType = zodType.optional();
    }

    shape[key] = zodType;
  }

  return z.object(shape);
}

/**
 * Convert MCP tool to LangChain tool
 */
function convertMCPToolToLangChain(
  mcpTool: any,
  client: ReturnType<typeof getMCPClient>
): DynamicStructuredTool {
  const zodSchema = jsonSchemaToZod(mcpTool.inputSchema);

  return new DynamicStructuredTool({
    name: mcpTool.name,
    description: mcpTool.description,
    schema: zodSchema,
    func: async (input: Record<string, any>) => {
      try {
        console.log(`🔧 Executing MCP tool: ${mcpTool.name}`, input);

        const response = await client.callTool(mcpTool.name, input);

        // Extract text content from MCP response
        if (response.content && Array.isArray(response.content)) {
          const textContent = response.content
            .filter((c: any) => c.type === 'text')
            .map((c: any) => c.text)
            .join('\n');
          return textContent;
        }

        return JSON.stringify(response);
      } catch (error: any) {
        console.error(`❌ MCP tool execution failed:`, error);
        return `Error executing tool: ${error.message}`;
      }
    },
  });
}

/**
 * Fetch and convert all MCP tools to LangChain format
 * For Next.js, we use the deployed URL
 */
export async function getMCPTools(
  serverUrl?: string
): Promise<DynamicStructuredTool[]> {
  // Skip MCP initialization during build time or SSR without URL
  if (
    typeof window === 'undefined' &&
    !serverUrl &&
    !process.env.NEXT_PUBLIC_APP_URL
  ) {
    console.log('⚠️ Skipping MCP tools - no URL available during SSR');
    return [];
  }

  // Use Next.js API route URL - FIXED: removed /sse endpoint
  const url =
    serverUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/mcp`
      : process.env.NEXT_PUBLIC_APP_URL
        ? `${process.env.NEXT_PUBLIC_APP_URL}/api/mcp`
        : 'http://localhost:3000/api/mcp');

  const client = getMCPClient(url);

  try {
    // Add timeout to prevent hanging
    const connectPromise = client.connect();
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error('MCP connection timeout after 5s')),
        5000
      )
    );

    await Promise.race([connectPromise, timeoutPromise]);

    // Get available tools
    const mcpTools = await client.listTools();

    // Convert to LangChain tools
    const langchainTools = mcpTools.map((tool) =>
      convertMCPToolToLangChain(tool, client)
    );

    console.log(`✅ Loaded ${langchainTools.length} MCP tools for LangChain`);
    return langchainTools;
  } catch (error) {
    console.error('❌ Failed to load MCP tools:', error);
    // Return empty array instead of throwing - allows app to continue without MCP
    return [];
  }
}

/**
 * Tool client compatible with existing code structure
 */
export class MCPToolClient {
  private tools: DynamicStructuredTool[] | null = null;

  constructor(private config?: { endpoint?: string }) {}

  /**
   * Get LangChain tools (lazy loaded)
   */
  async getLangChainTools(): Promise<DynamicStructuredTool[]> {
    if (!this.tools) {
      this.tools = await getMCPTools(this.config?.endpoint);
    }
    return this.tools;
  }

  /**
   * Refresh tools from server
   */
  async refreshTools(): Promise<DynamicStructuredTool[]> {
    this.tools = await getMCPTools(this.config?.endpoint);
    return this.tools;
  }
}

/**
 * Create tool client (drop-in replacement for wxflows)
 */
export function createMCPToolClient(config?: {
  endpoint?: string;
}): MCPToolClient {
  return new MCPToolClient(config);
}
