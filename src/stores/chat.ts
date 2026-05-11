/**
 * chat.ts - Pinia 全局状态管理 Store
 *
 * 本文件是前端的核心状态管理中心，管理会话列表、消息、输入状态等所有 UI 数据。
 * 采用 Pinia 的 Composition API 风格（defineStore + setup 函数）。
 *
 * 核心职责：
 * 1. 会话管理 —— 创建、切换、删除会话，持久化到 localStorage
 * 2. 消息管理 —— 发送消息、接收流式回复、处理工具调用事件
 * 3. UI 状态 —— 侧边栏开关、错误/通知提示、响应中状态
 *
 * 数据持久化策略：
 * - 会话列表存储在 localStorage（key: yuan-agent-chat-sessions-v2）
 * - 活跃会话 ID 单独存储（key: yuan-agent-active-session-id-v2）
 * - 页面刷新后自动恢复
 */
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { streamAgentChat } from '@/services/qwen';
import type { ChatMessage, ChatSession, QwenMessage, ToolInvocation } from '@/types/chat';

/** localStorage 存储键 —— 会话列表 */
const SESSION_STORAGE_KEY = 'mind-chat-sessions-v2';
/** localStorage 存储键 —— 当前活跃会话 ID */
const ACTIVE_SESSION_KEY = 'mind-chat-active-session-id-v2';

/** 生成带前缀的唯一 ID，格式如 user-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx */
function uid(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** 创建一条基础消息对象 */
function createMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: uid(role),
    role,
    content,
    createdAt: Date.now(),
    status: 'idle'
  };
}

/** 创建一条已完成状态的助手消息（用于欢迎语等场景） */
function createInitialAssistantMessage(content: string) {
  const message = createMessage('assistant', content);
  message.status = 'done';
  return message;
}

/** 创建一个新会话，包含默认欢迎消息 */
function createSession(title = '新对话'): ChatSession {
  const now = Date.now();
  return {
    id: uid('session'),
    title,
    createdAt: now,
    updatedAt: now,
    messages: [createInitialAssistantMessage('你好，我是 MindChat 智能助手。你可以直接提问，我会尽力为你解答。')]
  };
}

/**
 * 将 ChatMessage[] 转换为 QwenMessage[]（发送给后端的格式）
 *
 * 过滤规则：
 * - 只保留 user 和 assistant 角色的消息
 * - 最多取最近 12 条，控制上下文长度
 */
function toConversationMessages(messages: ChatMessage[]): QwenMessage[] {
  return messages
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .slice(-12)
    .map((message) => ({
      role: message.role as 'user' | 'assistant',
      content: message.content
    }));
}

/**
 * 合并工具调用 —— 如果同一 id 的工具已存在则更新，否则追加
 *
 * 原因：工具调用的状态会从 running → success/error 更新，
 * 需要在同一个 tools 数组中原地更新而非重复添加。
 */
function mergeTool(tools: ToolInvocation[], nextTool: ToolInvocation) {
  const current = tools.find((item) => item.id === nextTool.id);
  if (current) {
    Object.assign(current, nextTool);
    return;
  }

  tools.push(nextTool);
}

/** 根据首条用户消息自动生成会话标题（取前 24 字） */
function buildSessionTitle(messages: ChatMessage[]) {
  const userMessage = messages.find((message) => message.role === 'user' && message.content.trim());
  if (!userMessage) {
    return '新对话';
  }

  return userMessage.content.trim().slice(0, 24) || '新对话';
}

/** 将会话列表序列化到 localStorage */
function serializeSessions(sessions: ChatSession[]) {
  if (typeof window === 'undefined') {
    return;
  }

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessions));
}

/**
 * 从 localStorage 反序列化会话列表
 *
 * 容错处理：
 * - 无数据时返回默认会话
 * - 解析失败时返回默认会话
 * - 活跃会话 ID 不存在时回退到第一个会话
 */
function deserializeSessions() {
  if (typeof window === 'undefined') {
    return { sessions: [createSession()], activeSessionId: '' };
  }

  const raw = localStorage.getItem(SESSION_STORAGE_KEY);
  const activeSessionId = localStorage.getItem(ACTIVE_SESSION_KEY) || '';

  if (!raw) {
    const session = createSession();
    return { sessions: [session], activeSessionId: session.id };
  }

  try {
    const parsed = JSON.parse(raw) as ChatSession[];
    if (!Array.isArray(parsed) || !parsed.length) {
      const session = createSession();
      return { sessions: [session], activeSessionId: session.id };
    }

    const normalized = parsed.map((session) => {
      const title = typeof session.title === 'string' && session.title.trim() ? session.title : '新对话';
      const messages = Array.isArray(session.messages) && session.messages.length
        ? session.messages
        : [createInitialAssistantMessage('你好，我是 MindChat 智能助手。')];

      return {
        ...session,
        title,
        messages,
        updatedAt: typeof session.updatedAt === 'number' ? session.updatedAt : Date.now(),
        createdAt: typeof session.createdAt === 'number' ? session.createdAt : Date.now()
      };
    });

    return {
      sessions: normalized,
      activeSessionId: normalized.some((session) => session.id === activeSessionId) ? activeSessionId : normalized[0].id
    };
  } catch {
    const session = createSession();
    return { sessions: [session], activeSessionId: session.id };
  }
}

/** 应用启动时从 localStorage 恢复初始状态 */
const initialState = deserializeSessions();

export const useChatStore = defineStore('chat', () => {
  // ==================== 响应式状态 ====================

  /** 所有会话列表 */
  const sessions = ref<ChatSession[]>(initialState.sessions);
  /** 当前活跃会话 ID */
  const activeConversationId = ref(initialState.activeSessionId || initialState.sessions[0].id);
  /** 输入框文本 */
  const input = ref('');
  /** 是否正在等待模型响应 */
  const isResponding = ref(false);
  /** 错误提示信息 */
  const errorMessage = ref('');
  /** 通知提示信息（如"已创建新对话"） */
  const noticeMessage = ref('');
  /** 移动端侧边栏是否展开 */
  const sidebarOpen = ref(false);
  /** 中断控制器，用于手动停止流式输出 */
  const abortController = ref<AbortController | null>(null);

  // ==================== 计算属性 ====================

  /** 当前活跃会话对象 */
  const activeSession = computed(() => {
    return sessions.value.find((session) => session.id === activeConversationId.value) || sessions.value[0];
  });
  /** 当前会话的消息列表 */
  const messages = computed(() => activeSession.value.messages);
  /** 当前会话的消息数量 */
  const messageCount = computed(() => activeSession.value.messages.length);
  /** 按更新时间倒序排列的会话列表（用于侧边栏展示） */
  const sessionList = computed(() =>
    [...sessions.value].sort((a, b) => b.updatedAt - a.updatedAt)
  );

  // ==================== 持久化 ====================

  /** 将当前会话列表和活跃会话 ID 写入 localStorage */
  function persistSessions() {
    serializeSessions(sessions.value);
    if (typeof window !== 'undefined') {
      localStorage.setItem(ACTIVE_SESSION_KEY, activeConversationId.value);
    }
  }

  /** 更新活跃会话的时间戳和标题，并持久化 */
  function touchActiveSession() {
    activeSession.value.updatedAt = Date.now();
    activeSession.value.title = buildSessionTitle(activeSession.value.messages);
    persistSessions();
  }

  // ==================== 输入与导航 ====================

  /** 追加语音识别结果到输入框 */
  function appendInput(text: string) {
    input.value = text;
  }

  /** 切换到指定会话 */
  function switchSession(sessionId: string) {
    if (sessionId === activeConversationId.value || isResponding.value) {
      return;
    }

    activeConversationId.value = sessionId;
    input.value = '';
    errorMessage.value = '';
    noticeMessage.value = '';
    persistSessions();
    closeSidebar();
  }

  /** 创建新会话并切换过去 */
  function createNewSession() {
    if (isResponding.value) {
      return;
    }

    const session = createSession();
    sessions.value = [session, ...sessions.value.filter((item) => item.id !== session.id)];
    activeConversationId.value = session.id;
    input.value = '';
    errorMessage.value = '';
    noticeMessage.value = '已创建新的对话。';
    persistSessions();
    closeSidebar();
  }

  /** 删除指定会话（至少保留一个） */
  function deleteSession(sessionId: string) {
    if (isResponding.value || sessions.value.length === 1) {
      return;
    }

    const nextSessions = sessions.value.filter((session) => session.id !== sessionId);
    if (!nextSessions.length) {
      return;
    }

    sessions.value = nextSessions;
    if (activeConversationId.value === sessionId) {
      activeConversationId.value = nextSessions[0].id;
    }
    noticeMessage.value = '会话已删除。';
    errorMessage.value = '';
    persistSessions();
  }

  /** 清空当前会话的消息 */
  function clearMessages() {
    if (isResponding.value) {
      return;
    }

    activeSession.value.messages = [createInitialAssistantMessage('新的会话已开始。你可以继续提问。')];
    activeSession.value.updatedAt = Date.now();
    activeSession.value.title = '新对话';
    input.value = '';
    errorMessage.value = '';
    noticeMessage.value = '当前会话已清空。';
    persistSessions();
  }

  /** 发起新对话（createNewSession 的别名） */
  function startFreshConversation() {
    createNewSession();
  }

  // ==================== UI 控制 ====================

  /** 切换侧边栏展开/收起 */
  function toggleSidebar() {
    sidebarOpen.value = !sidebarOpen.value;
  }

  /** 关闭侧边栏 */
  function closeSidebar() {
    sidebarOpen.value = false;
  }

  /** 手动停止流式输出 */
  function stopStreaming() {
    abortController.value?.abort();
    abortController.value = null;
    isResponding.value = false;

    // 找到正在流式输出的助手消息，标记为完成或错误
    const assistantMessage = [...activeSession.value.messages].reverse().find((message) => message.role === 'assistant' && message.status === 'streaming');
    if (assistantMessage) {
      assistantMessage.status = assistantMessage.content.trim() ? 'done' : 'error';
      if (!assistantMessage.content.trim()) {
        assistantMessage.content = '已停止本次输出。';
      }
    }

    noticeMessage.value = '已停止生成。';
    touchActiveSession();
  }

  // ==================== 核心对话逻辑 ====================

  /**
   * 发送消息 —— 整个对话流程的入口
   *
   * 流程：
   * 1. 创建用户消息并追加到当前会话
   * 2. 创建一条空的助手消息（status: streaming）
   * 3. 调用 streamAgentChat 发起 SSE 请求
   * 4. 通过事件回调实时更新助手消息内容、工具调用状态
   * 5. 完成后标记助手消息为 done
   * 6. 支持通过 AbortController 手动中断
   */
  async function sendMessage(raw?: string) {
    const content = (raw ?? input.value).trim();
    if (!content || isResponding.value) {
      return;
    }

    errorMessage.value = '';
    noticeMessage.value = '';

    // 1. 追加用户消息
    const userMessage = createMessage('user', content);
    activeSession.value.messages.push(userMessage);
    input.value = '';
    isResponding.value = true;
    touchActiveSession();

    // 2. 创建空的助手消息占位
    const assistantMessageDraft: ChatMessage = {
      id: uid('assistant'),
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      status: 'streaming',
      tools: []
    };

    activeSession.value.messages.push(assistantMessageDraft);
    const assistantMessage = activeSession.value.messages[activeSession.value.messages.length - 1] as ChatMessage;
    touchActiveSession();

    // 3. 创建中断控制器
    const controller = new AbortController();
    abortController.value = controller;

    try {
      // 4. 发起流式请求
      await streamAgentChat(
        toConversationMessages(activeSession.value.messages.slice(0, -1)),
        (event) => {
          // token 事件 —— 逐字拼接助手回复
          if (event.type === 'token' && event.token) {
            assistantMessage.content += event.token;
            touchActiveSession();
          }

          // tool 事件 —— 更新工具调用状态
          if (event.type === 'tool' && event.tool) {
            mergeTool(assistantMessage.tools ?? (assistantMessage.tools = []), event.tool);
            touchActiveSession();
          }

          // error 事件 —— 标记消息为错误状态
          if (event.type === 'error') {
            assistantMessage.status = 'error';
            assistantMessage.content = event.details ? `${event.message || '请求失败'}\n${event.details}` : event.message || '请求失败';
            errorMessage.value = assistantMessage.content;
            touchActiveSession();
          }

          // done 事件 —— 对话完成，汇总工具调用结果
          if (event.type === 'done') {
            if (event.tools?.length) {
              assistantMessage.tools = event.tools;
            }
            if (assistantMessage.status !== 'error') {
              assistantMessage.status = 'done';
            }
            touchActiveSession();
          }
        },
        controller.signal
      );

      // 5. 流式请求正常结束，确保标记为 done
      if (!controller.signal.aborted && assistantMessage.status !== 'error') {
        assistantMessage.status = 'done';
      }
    } catch (error) {
      // 用户主动中断，不做错误处理
      if (controller.signal.aborted) {
        return;
      }

      // 网络或其他异常
      assistantMessage.status = 'error';
      assistantMessage.content = error instanceof Error ? error.message : '请求失败，请稍后重试。';
      errorMessage.value = assistantMessage.content;
    } finally {
      // 清理中断控制器，恢复响应状态
      if (abortController.value === controller) {
        abortController.value = null;
      }
      isResponding.value = false;
      touchActiveSession();
    }
  }

  // ==================== 导出 ====================

  return {
    activeConversationId,
    activeSession,
    appendInput,
    clearMessages,
    closeSidebar,
    createNewSession,
    deleteSession,
    errorMessage,
    input,
    isResponding,
    messageCount,
    messages,
    noticeMessage,
    sendMessage,
    sessionList,
    sidebarOpen,
    startFreshConversation,
    stopStreaming,
    switchSession,
    toggleSidebar
  };
});
