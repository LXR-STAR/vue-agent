/**
 * chat.ts - 全局类型定义文件
 *
 * 本文件定义了项目中所有核心数据结构，包括消息、会话、工具调用、SSE 事件等。
 * 这些类型贯穿前端各个模块（store / services / components），是理解项目数据流的基础。
 */

/** 消息角色枚举：user（用户）、assistant（助手）、system（系统）、tool（工具返回） */
export type Role = 'user' | 'assistant' | 'system' | 'tool';

/** 消息状态枚举：idle（初始）、streaming（流式输出中）、done（完成）、error（出错） */
export type MessageStatus = 'idle' | 'streaming' | 'done' | 'error';

/** 工具调用状态：pending（待执行）、running（执行中）、success（成功）、error（失败） */
export type ToolStatus = 'pending' | 'running' | 'success' | 'error';

/** 工具调用记录 —— 记录模型发起的一次 MCP 工具调用的完整信息 */
export interface ToolInvocation {
  /** 工具调用唯一标识，由模型返回 */
  id: string;
  /** 工具名称，如 get_current_time */
  name: string;
  /** 工具调用参数 */
  args: Record<string, unknown>;
  /** 调用状态 */
  status: ToolStatus;
  /** 工具返回结果文本 */
  result?: string;
}

/** 聊天消息 —— 一条完整的对话消息 */
export interface ChatMessage {
  /** 消息唯一标识，格式如 user-xxx / assistant-xxx */
  id: string;
  /** 发送者角色 */
  role: Role;
  /** 消息文本内容 */
  content: string;
  /** 创建时间戳 */
  createdAt: number;
  /** 消息当前状态（用于控制 UI 展示） */
  status: MessageStatus;
  /** 该消息触发的工具调用列表 */
  tools?: ToolInvocation[];
}

/** 会话 —— 一次完整的对话上下文 */
export interface ChatSession {
  /** 会话唯一标识 */
  id: string;
  /** 会话标题（自动取首条用户消息前 24 字） */
  title: string;
  /** 创建时间戳 */
  createdAt: number;
  /** 最后更新时间戳（用于排序） */
  updatedAt: number;
  /** 会话中的消息列表 */
  messages: ChatMessage[];
}

/**
 * 后端 SSE 事件类型
 *
 * 后端通过 Server-Sent Events 向前端推送以下类型的事件：
 * - token：流式输出的单个 token
 * - tool：工具调用的状态更新（running / success / error）
 * - done：整个对话流程完成
 * - error：服务端错误
 */
export interface BackendStreamEvent {
  type: 'token' | 'tool' | 'done' | 'error';
  /** token 事件携带的文本片段 */
  token?: string;
  /** tool 事件携带的工具调用信息 */
  tool?: ToolInvocation;
  /** done 事件携带的所有工具调用汇总 */
  tools?: ToolInvocation[];
  /** error 事件的错误信息 */
  message?: string;
  /** error 事件的详细描述 */
  details?: string;
  /** error 事件的错误码 */
  code?: string;
}

/** API 错误响应结构 */
export interface ApiErrorPayload {
  /** 错误摘要 */
  error: string;
  /** 错误详情 */
  details?: string;
  /** 错误码，如 MISSING_API_KEY / RATE_LIMITED */
  code?: string;
}

/** 发送给 Qwen 模型的消息格式（OpenAI Compatible） */
export interface QwenMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}
