/**
 * server/index.js - 后端主服务
 *
 * 基于 Express 搭建的 Node.js 后端服务，核心职责：
 * 1. 提供 /api/chat/stream SSE 流式对话接口
 * 2. 通过 MCP Client 连接 MCP Server 获取工具能力
 * 3. 调用 Qwen 大模型 API（OpenAI Compatible）进行对话生成
 * 4. 托管前端静态资源（dist 目录）
 *
 * 架构概览：
 *   前端 → POST /api/chat/stream → 本服务
 *     → MCP Client → MCP Server（获取工具列表、执行工具调用）
 *     → Qwen API（对话生成）
 *     → SSE 流式推送回前端
 *
 * 工具调用流程（Agent Loop）：
 *   1. 拼接 system prompt + 用户消息
 *   2. 调用 Qwen API（非流式），携带 tools 参数
 *   3. 如果模型返回 tool_calls，执行 MCP 工具调用
 *   4. 将工具结果追加到消息列表，再次调用 Qwen API
 *   5. 最多循环 4 轮，直到模型不再调用工具
 *   6. 最后一次调用 Qwen API（流式），逐 token 推送给前端
 */
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client as McpClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// 加载环境变量：优先 .env.local，再 .env
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

app.use(cors());
app.use(express.json({ limit: '4mb' }));

/** 服务配置：从环境变量读取，提供默认值 */
const config = {
  apiKey: process.env.QWEN_API_KEY,
  baseUrl: (process.env.QWEN_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/$/, ''),
  model: process.env.QWEN_MODEL || 'qwen-plus',
  port: Number(process.env.SERVER_PORT || 8787)
};

// ==================== 错误处理工具 ====================

/** 创建带错误码的应用错误对象 */
function createAppError(code, message, details = '', status = 500) {
  const error = new Error(message);
  error.code = code;
  error.details = details;
  error.status = status;
  return error;
}

/** 从未知错误中提取结构化错误信息 */
function getErrorPayload(error, fallbackMessage) {
  if (error && typeof error === 'object' && 'message' in error) {
    return {
      code: error.code || 'UNKNOWN_ERROR',
      message: error.message || fallbackMessage,
      details: error.details || '',
      status: error.status || 500
    };
  }

  return {
    code: 'UNKNOWN_ERROR',
    message: fallbackMessage,
    details: '',
    status: 500
  };
}

// ==================== Qwen API 通信 ====================

/**
 * 调用 Qwen API 的统一封装
 *
 * @param endpoint - API 路径，如 /chat/completions
 * @param body - 请求体
 * @param stream - 是否流式请求（流式返回原始 Response，非流式返回解析后的 JSON）
 */
async function qwenFetch(endpoint, body, stream = false) {
  if (!config.apiKey) {
    throw createAppError('MISSING_API_KEY', '缺少 Qwen API Key', '请检查服务端 `.env.local` 中的 `QWEN_API_KEY` 配置。', 500);
  }

  let response;
  try {
    response = await fetch(`${config.baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify(body)
    });
  } catch {
    throw createAppError(
      'NETWORK_UNREACHABLE',
      '无法连接到 Qwen 服务',
      '当前运行环境访问 DashScope 失败。请检查网络、代理、VPN 或防火墙设置。',
      502
    );
  }

  // 处理 HTTP 错误状态码
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    if (response.status === 401) {
      throw createAppError('INVALID_API_KEY', 'Qwen API Key 无效或已过期', text || '请检查 `QWEN_API_KEY` 是否正确。', 401);
    }

    if (response.status === 429) {
      throw createAppError('RATE_LIMITED', 'Qwen 请求过于频繁', text || '请稍后重试，或检查账户配额是否充足。', 429);
    }

    throw createAppError('QWEN_HTTP_ERROR', `Qwen 请求失败（${response.status}）`, text || '上游模型服务返回异常响应。', 502);
  }

  if (stream) {
    return response;
  }

  return response.json();
}

// ==================== SSE 工具 ====================

/** 向客户端发送一个 SSE 事件 */
function sendSse(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

// ==================== MCP 会话管理 ====================

/** MCP 会话单例 Promise（懒初始化，全局复用） */
let mcpSessionPromise = null;

/**
 * 创建或复用 MCP 会话
 *
 * MCP Client 通过 StdioTransport 与 mcp-server.js 子进程通信。
 * 会话创建后缓存在 mcpSessionPromise 中，后续请求复用同一会话。
 * 如果连接失败，清除缓存以便下次重试。
 */
async function createMcpSession() {
  if (mcpSessionPromise) {
    return mcpSessionPromise;
  }

  mcpSessionPromise = (async () => {
    const client = new McpClient({
      name: 'mind-chat-orchestrator',
      version: '1.0.0'
    });

    // 通过 Stdio 启动 mcp-server.js 子进程
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.resolve(__dirname, './mcp-server.js')],
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        NODE_ENV: process.env.NODE_ENV || 'development'
      },
      stderr: 'pipe'
    });

    // 将 MCP Server 的 stderr 输出转发到主进程日志
    if (transport.stderr) {
      transport.stderr.on('data', (chunk) => {
        const message = chunk.toString().trim();
        if (message) {
          console.error(`[mcp-server] ${message}`);
        }
      });
    }

    await client.connect(transport);

    return {
      client,
      transport,
      /** 关闭 MCP 会话并清除缓存 */
      async close() {
        mcpSessionPromise = null;
        await client.close().catch(() => { });
        await transport.close().catch(() => { });
      }
    };
  })().catch((error) => {
    mcpSessionPromise = null;
    throw error;
  });

  return mcpSessionPromise;
}

// ==================== 工具调用辅助 ====================

/** 从 MCP 工具返回结果中提取结构化内容 */
function normalizeStructuredContent(result) {
  if (result && typeof result === 'object' && 'structuredContent' in result && result.structuredContent) {
    return result.structuredContent;
  }
  if (result && typeof result === 'object' && 'toolResult' in result) {
    return result.toolResult;
  }
  return {};
}

/** 从 MCP 工具返回结果中提取文本内容 */
function contentToText(result) {
  if (!result || typeof result !== 'object' || !('content' in result) || !Array.isArray(result.content)) {
    return '';
  }

  return result.content
    .filter((item) => item && typeof item === 'object' && item.type === 'text')
    .map((item) => item.text || '')
    .join('\n')
    .trim();
}

/** 将 MCP 工具定义转换为 Qwen API 的 tools 格式 */
function buildToolDefinitions(tools) {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description || '',
      parameters: tool.inputSchema || {
        type: 'object',
        properties: {}
      }
    }
  }));
}

/** 通过 MCP Client 执行单个工具调用，返回结构化结果 */
async function executeToolCallWithMcp(client, toolCall) {
  const name = toolCall.function?.name || 'unknown';
  const args = toolCall.function?.arguments ? JSON.parse(toolCall.function.arguments) : {};
  const result = await client.callTool({
    name,
    arguments: args
  });

  const structured = normalizeStructuredContent(result);
  const text = contentToText(result);
  const isError = !!(result && typeof result === 'object' && 'isError' in result && result.isError);

  return {
    args,
    isError,
    resultText: text || JSON.stringify(structured, null, 2),
    resultPayload: structured
  };
}

// ==================== API 路由 ====================

/** 健康检查接口：验证 MCP 连接是否正常 */
app.get('/api/health', async (_, res) => {
  try {
    const session = await createMcpSession();
    await session.client.listTools();
    res.json({ ok: true, mcp: true });
  } catch (error) {
    const payload = getErrorPayload(error, 'MCP 健康检查失败');
    res.status(payload.status).json({
      ok: false,
      code: payload.code,
      error: payload.message,
      details: payload.details
    });
  }
});

/**
 * 流式对话接口 —— 核心路由
 *
 * 请求格式：POST { messages: [{ role, content }] }
 * 响应格式：SSE 事件流（token / tool / done / error）
 *
 * Agent Loop 流程：
 * 1. 初始化 MCP 会话，获取可用工具列表
 * 2. 拼接 system prompt + 用户消息
 * 3. 循环调用 Qwen API（最多 4 轮）：
 *    a. 非流式调用，携带 tools 参数
 *    b. 如果模型返回 tool_calls，逐个执行并通过 SSE 推送状态
 *    c. 将工具结果追加到消息列表
 * 4. 工具调用结束后，流式调用 Qwen API 生成最终回复
 * 5. 逐 token 通过 SSE 推送给前端
 */
app.post('/api/chat/stream', async (req, res) => {
  // 设置 SSE 响应头
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  try {
    const session = await createMcpSession();
    const availableTools = await session.client.listTools();
    const incomingMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];

    // 拼接 system prompt
    const messages = [
      {
        role: 'system',
        content: [
          '你是 MindChat，一个友好的中文 AI 助手。',
          '你可以通过 MCP 工具获取当前时间。',
          '回答需要清晰、结构化、简洁。'
        ].join('\n')
      },
      ...incomingMessages
    ];

    const gatheredTools = [];
    const toolDefinitions = buildToolDefinitions(availableTools.tools || []);

    // Agent Loop：最多 4 轮工具调用
    for (let round = 0; round < 4; round += 1) {
      // 非流式调用，让模型决定是否需要调用工具
      const completion = await qwenFetch('/chat/completions', {
        model: config.model,
        stream: false,
        temperature: 0.4,
        messages,
        tools: toolDefinitions,
        tool_choice: 'auto'
      });

      const choice = completion.choices?.[0]?.message;
      const toolCalls = choice?.tool_calls || [];

      // 模型不再调用工具，退出循环
      if (!toolCalls.length) {
        if (choice) {
          messages.push(choice);
        }
        break;
      }

      // 将助手的工具调用意图追加到消息列表
      messages.push({
        role: 'assistant',
        content: choice.content || '',
        tool_calls: toolCalls
      });

      // 逐个执行工具调用
      for (const toolCall of toolCalls) {
        const previewArgs = toolCall.function?.arguments ? JSON.parse(toolCall.function.arguments) : {};

        // 推送工具调用开始事件
        sendSse(res, 'tool', {
          id: toolCall.id,
          name: toolCall.function?.name,
          args: previewArgs,
          status: 'running'
        });

        // 执行工具调用
        const executed = await executeToolCallWithMcp(session.client, toolCall);

        // 记录工具调用结果
        gatheredTools.push({
          id: toolCall.id,
          name: toolCall.function?.name,
          args: executed.args,
          status: executed.isError ? 'error' : 'success',
          result: executed.resultText
        });

        // 推送工具调用完成事件
        sendSse(res, 'tool', {
          id: toolCall.id,
          name: toolCall.function?.name,
          args: executed.args,
          status: executed.isError ? 'error' : 'success',
          result: executed.resultPayload
        });

        // 将工具结果追加到消息列表（供下一轮模型调用使用）
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(executed.resultPayload)
        });
      }
    }

    // 最终流式生成回复
    const streamResponse = await qwenFetch('/chat/completions', {
      model: config.model,
      stream: true,
      temperature: 0.4,
      messages
    }, true);

    // 解析 Qwen API 的 SSE 流，转发给前端
    const reader = streamResponse.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // 按 \n\n 分割 SSE 事件块
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const event of events) {
        const lines = event.split('\n').map((line) => line.trim()).filter(Boolean);
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();

          // Qwen API 流结束标记
          if (raw === '[DONE]') {
            sendSse(res, 'done', { tools: gatheredTools });
            res.end();
            return;
          }

          try {
            const json = JSON.parse(raw);
            const token = json.choices?.[0]?.delta?.content;
            if (token) {
              sendSse(res, 'token', { token });
            }
          } catch {
            // 忽略无法解析的 chunk
          }
        }
      }
    }

    // 流正常结束
    sendSse(res, 'done', { tools: gatheredTools });
    res.end();
  } catch (error) {
    // 错误处理：通过 SSE 推送错误事件
    const payload = getErrorPayload(error, '服务异常');
    sendSse(res, 'error', {
      code: payload.code,
      message: payload.message,
      details: payload.details
    });
    res.end();
  }
});

// ==================== 静态资源托管 ====================

// 托管前端构建产物
app.use(express.static(path.resolve(__dirname, '../dist')));

// SPA 路由回退：所有未匹配的 GET 请求返回 index.html
app.get('*', (_, res) => {
  res.sendFile(path.resolve(__dirname, '../dist/index.html'));
});

// ==================== 启动服务 ====================

app.listen(config.port, '127.0.0.1', () => {
  console.log(`Server running at http://127.0.0.1:${config.port}`);
});
