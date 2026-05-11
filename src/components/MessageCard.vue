<!--
  MessageCard.vue - 单条消息卡片组件

  核心职责：
  - 渲染单条消息的头像、角色标签、时间、内容
  - 助手消息通过 renderMarkdown 渲染为 HTML（支持 Markdown 格式）
  - 展示工具调用面板（工具名称、参数、状态、结果）
  - 流式输出时显示"流式输出中"状态指示

  安全说明：
  - 使用 v-html 渲染 Markdown，但 markdown.ts 中已通过 DOMPurify 过滤 XSS
-->
<template>
  <article class="message-row" :class="[`message-${message.role}`]">
    <!-- 头像标识 -->
    <div class="avatar-dot">{{ avatar }}</div>

    <div class="message-main">
      <!-- 消息元信息：角色、时间、状态 -->
      <div class="message-meta">
        <strong>{{ roleLabel }}</strong>
        <span>{{ timeLabel }}</span>
        <span v-if="message.status === 'streaming'" class="streaming-indicator">正在输入...</span>
      </div>

      <!-- 消息正文：Markdown 渲染 -->
      <div class="message-content" v-html="html"></div>

      <!-- 工具调用面板 -->
      <section v-if="message.tools?.length" class="tool-panel">
        <div class="source-header">
          <strong>工具调用</strong>
          <span>{{ message.tools.length }} 次</span>
        </div>
        <article v-for="tool in message.tools" :key="tool.id" class="tool-card">
          <div class="tool-topline">
            <strong>{{ tool.name }}</strong>
            <!-- 工具调用状态标签 -->
            <span :class="['tool-status', `tool-${tool.status}`]">{{ toolStatusText(tool.status) }}</span>
          </div>
          <!-- 工具调用参数 -->
          <pre>{{ JSON.stringify(tool.args, null, 2) }}</pre>
          <!-- 工具返回结果 -->
          <p v-if="tool.result">{{ tool.result }}</p>
        </article>
      </section>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { renderMarkdown } from '@/services/markdown';
import type { ChatMessage, ToolStatus } from '@/types/chat';

const props = defineProps<{
  message: ChatMessage;
}>();

/** 消息内容渲染为安全 HTML，流式输出中显示占位文本 */
const html = computed(() => renderMarkdown(props.message.content || (props.message.status === 'streaming' ? '正在思考中...' : '')));
/** 角色标签：助手显示 MindChat，用户显示"你" */
const roleLabel = computed(() => (props.message.role === 'assistant' ? 'MindChat' : '你'));
/** 头像文字 */
const avatar = computed(() => (props.message.role === 'assistant' ? 'M' : '你'));
/** 格式化消息时间为 HH:mm */
const timeLabel = computed(() =>
  new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(props.message.createdAt)
);

/** 工具状态文本转换 */
function toolStatusText(status: ToolStatus) {
  const map: Record<ToolStatus, string> = {
    pending: '等待中',
    running: '执行中',
    success: '成功',
    error: '失败'
  };
  return map[status] || status;
}
</script>
