// /media/deep/D18/Projects/agent_langgraph/lib/mcp/client.ts

export class MCPClient {
  private connected: boolean = false;
  private requestId: number = 1;

  constructor(private serverUrl: string = 'http://localhost:3000/api/mcp') {}

  /**
   * Send JSON-RPC request
   */
  private async request(method: string, params?: any): Promise<any> {
    const body = {
      jsonrpc: '2.0',
      id: this.requestId++,
      method,
      params,
    };

    console.log('📤 Sending request:', method);

    const response = await fetch(this.serverUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    }

    const result = await response.json();

    if (result.error) {
      throw new Error(`MCP Error: ${result.error.message}`);
    }

    return result.result;
  }

  /**
   * Connect to MCP server (initialize)
   */
  async connect(): Promise<void> {
    if (this.connected) {
      console.log('⚡ MCP Client already connected');
      return;
    }

    try {
      console.log('🔌 Connecting to MCP Server...', this.serverUrl);

      const result = await this.request('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: {
          name: 'langchain-agent',
          version: '1.0.0',
        },
      });

      this.connected = true;
      console.log('✅ MCP Client connected:', result.serverInfo?.name);
    } catch (error) {
      console.error('❌ Failed to connect:', error);
      throw error;
    }
  }

  /**
   * List all available tools
   */
  async listTools(): Promise<any[]> {
    if (!this.connected) {
      await this.connect();
    }

    try {
      console.log('📋 Requesting tools list...');

      const result = await this.request('tools/list');

      console.log(
        '✅ Available tools:',
        result.tools.map((t: any) => t.name).join(', ')
      );
      return result.tools || [];
    } catch (error) {
      console.error('❌ Failed to list tools:', error);
      throw error;
    }
  }

  /**
   * Call a tool
   */
  async callTool(name: string, args: Record<string, any>): Promise<any> {
    if (!this.connected) {
      await this.connect();
    }

    try {
      console.log(`🔧 Calling tool: ${name}`, args);

      const result = await this.request('tools/call', {
        name,
        arguments: args,
      });

      console.log(`✅ Tool result received`);
      return result;
    } catch (error) {
      console.error(`❌ Tool call failed:`, error);
      throw error;
    }
  }

  /**
   * Disconnect (cleanup)
   */
  async disconnect(): Promise<void> {
    this.connected = false;
    console.log('🔌 MCP Client disconnected');
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.connected;
  }
}

// Singleton instance
let clientInstance: MCPClient | null = null;

/**
 * Get or create MCP client singleton
 */
export function getMCPClient(serverUrl?: string): MCPClient {
  if (!clientInstance) {
    clientInstance = new MCPClient(serverUrl);
  }
  return clientInstance;
}

/**
 * Reset client instance
 */
export function resetMCPClient(): void {
  if (clientInstance) {
    clientInstance.disconnect();
    clientInstance = null;
    console.log('🔄 MCP Client reset');
  }
}
