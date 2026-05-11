/**
 * qwen.ts - 前端与后端 SSE 流式通信服务
 *
 * 本文件封装了前端与后端 /api/chat/stream 接口的通信逻辑，
 * 核心是 streamAgentChat 函数，它通过 fetch + ReadableStream 解析 SSE 数据流，
 * 将后端推送的 token / tool / done / error 事件分发给上层回调。
 *
 * 数据流方向：
 *   前端 sendMessage() → streamAgentChat() → fetch POST /api/chat/stream
 *     → 后端返回 SSE 流 → ReadableStream 逐块读取 → 解析事件 → 回调通知 store
 */
import type { ApiErrorPayload, BackendStreamEvent, QwenMessage } from '@/types/chat';

/** 格式化后端错误响应为可读字符串 */
function formatApiError(payload: Partial<ApiErrorPayload>, fallback: string) {
  const message = payload.error || fallback;
  return payload.details ? `${message}\n${payload.details}` : message;
}

/**
 * 解析单个 SSE 数据块
 *
 * SSE 格式示例：
 *   event: token
 *   data: {"token":"你"}
 *
 * 返回 { event: 'token', data: '{"token":"你"}' }
 */
function parseSseChunk(chunk: string) {
  const lines = chunk.split('\n').map((line) => line.trim()).filter(Boolean);
  const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim() || 'message';
  const data = lines.find((line) => line.startsWith('data:'))?.slice(5).trim() || '{}';
  return { event, data };
}

/**
 * 流式对话请求 —— 核心通信函数
 *
 * @param messages - 发送给后端的消息列表（不含 system prompt，由后端拼接）
 * @param onEvent - SSE 事件回调，store 层通过此回调更新 UI 状态
 * @param signal - AbortSignal，用于支持用户手动中断生成
 *
 * 工作流程：
 * 1. 向 /api/chat/stream 发起 POST 请求
 * 2. 通过 ReadableStream 持续读取响应体
 * 3. 按 \n\n 分割 SSE 事件块，解析 event 和 data 字段
 * 4. 根据 event 类型分发到 onEvent 回调
 * 5. 收到 [DONE] 或流结束时停止
 */
export async function streamAgentChat(
  messages: QwenMessage[],
  onEvent: (event: BackendStreamEvent) => void,
  signal?: AbortSignal
) {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ messages }),
    signal
  });

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `请求失败：${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  // 缓冲区：SSE 数据可能跨 chunk 到达，需要缓冲拼接
  let buffer = '';

  while (true) {
    // 检查是否已被用户中断
    if (signal?.aborted) {
      await reader.cancel();
      break;
    }

    const { value, done } = await reader.read();
    if (done) break;

    // 将二进制 chunk 解码并拼入缓冲区
    buffer += decoder.decode(value, { stream: true });

    // SSE 事件以 \n\n 分隔，按此拆分
    const segments = buffer.split('\n\n');
    // 最后一段可能不完整，保留在缓冲区等待下次拼接
    buffer = segments.pop() ?? '';

    for (const segment of segments) {
      const { event, data } = parseSseChunk(segment);
      const payload = JSON.parse(data);

      // 逐 token 输出事件 —— 用于实时拼接助手回复
      if (event === 'token') {
        onEvent({ type: 'token', token: payload.token });
      }

      // 工具调用状态更新事件 —— 展示工具执行进度
      if (event === 'tool') {
        onEvent({
          type: 'tool',
          tool: {
            id: payload.id,
            name: payload.name,
            args: payload.args || {},
            status: payload.status,
            result:
              typeof payload.result === 'string'
                ? payload.result
                : payload.result
                  ? JSON.stringify(payload.result, null, 2)
                  : undefined
          }
        });
      }

      // 服务端错误事件
      if (event === 'error') {
        onEvent({
          type: 'error',
          message: payload.message || '请求失败',
          details: payload.details,
          code: payload.code
        });
      }

      // 对话完成事件 —— 携带工具调用汇总
      if (event === 'done') {
        onEvent({ type: 'done', tools: payload.tools || [] });
      }
    }
  }
}
