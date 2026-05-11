/**
 * server/mcp-server.js - MCP 工具服务进程
 *
 * 基于 MCP SDK 搭建的工具服务，通过 Stdio 通信协议与主服务（index.js）交互。
 * 主服务作为 MCP Client，本文件作为 MCP Server，运行在子进程中。
 *
 * 当前注册的工具：
 * - get_current_time：获取当前系统时间（ISO + 中文本地化格式）
 *
 * 扩展方式：
 * - 调用 server.registerTool() 注册新工具
 * - 提供 description（工具描述）和 inputSchema（参数校验，基于 Zod）
 * - 返回 toTextContent() 或 toErrorContent() 格式的结果
 *
 * 通信协议：
 * - StdioServerTransport：通过 stdin/stdout 进行 JSON-RPC 通信
 * - 主服务通过 StdioClientTransport 启动本进程并建立连接
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

// 加载环境变量
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config();

/** 服务配置 */
const config = {
  apiKey: process.env.QWEN_API_KEY,
  baseUrl: (process.env.QWEN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/$/, '')
};

// ==================== 错误处理 ====================

/** 创建带错误码的应用错误对象 */
function createAppError(code, message, details = '', status = 500) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  error.status = status;
  return error;
}

// ==================== 返回值格式化 ====================

/** 将值格式化为 MCP 工具成功返回格式（包含文本内容和结构化内容） */
function toTextContent(value) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(value, null, 2)
      }
    ],
    structuredContent: value
  };
}

/** 将错误格式化为 MCP 工具错误返回格式 */
function toErrorContent(error) {
  return {
    content: [
      {
        type: 'text',
        text: error.details ? `${error.message}\n${error.details}` : error.message
      }
    ],
    structuredContent: {
      code: error.code || 'UNKNOWN_ERROR',
      message: error.message,
      details: error.details || ''
    },
    isError: true
  };
}

// ==================== MCP Server 初始化 ====================

const server = new McpServer({
  name: 'yuan-agent-mcp-server',
  version: '1.0.0'
});

/**
 * 注册工具：get_current_time
 *
 * 功能：获取当前系统时间
 * 参数：无
 * 返回：{ iso: ISO 格式时间, locale: 中文本地化时间 }
 */
server.registerTool(
  'get_current_time',
  {
    description: '获取当前系统时间',
    inputSchema: z.object({})
  },
  async () =>
    toTextContent({
      iso: new Date().toISOString(),
      locale: new Date().toLocaleString('zh-CN', { hour12: false })
    })
);

// ==================== 启动服务 ====================

// 通过 Stdio 传输层启动 MCP Server，等待主服务连接
const transport = new StdioServerTransport();
await server.connect(transport);
