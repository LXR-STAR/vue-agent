<!--
  SessionPanel.vue - 会话列表面板组件

  核心职责：
  - 展示所有会话卡片，按更新时间排序
  - 高亮当前活跃会话
  - 支持切换会话、新建会话、删除会话

  交互设计：
  - 点击会话卡片切换到该会话
  - 删除按钮使用 @click.stop 阻止冒泡，避免触发切换
  - 至少保留一个会话，最后一个会话禁用删除
-->
<template>
  <aside class="session-panel">
    <!-- 面板头部 -->
    <div class="session-panel-header">
      <div>
        <p class="section-label">对话历史</p>
        <h2>最近对话</h2>
      </div>
      <!-- 新建会话按钮 -->
      <button class="nav-icon-button" :disabled="disabled" @click="$emit('new-session')">＋</button>
    </div>

    <!-- 会话列表 -->
    <div class="session-list">
      <article
        v-for="session in sessions"
        :key="session.id"
        class="session-card"
        :class="{ 'session-card-active': session.id === activeSessionId }"
        @click="$emit('switch-session', session.id)"
      >
        <div class="session-card-body">
          <!-- 会话标题（取首条用户消息前 24 字） -->
          <strong>{{ session.title }}</strong>
          <!-- 更新时间 + 消息数量 -->
          <p>{{ formatTime(session.updatedAt) }} · {{ session.messages.length }} 条消息</p>
        </div>
        <!-- 删除按钮：阻止冒泡，至少保留一个会话 -->
        <button
          class="session-delete"
          :disabled="disabled || sessions.length === 1"
          @click.stop="$emit('delete-session', session.id)"
        >
          删除
        </button>
      </article>
    </div>
  </aside>
</template>

<script setup lang="ts">
import type { ChatSession } from '@/types/chat';

defineProps<{
  /** 会话列表（已按更新时间倒序排列） */
  sessions: ChatSession[];
  /** 当前活跃会话 ID */
  activeSessionId: string;
  /** 是否禁用操作（响应中时禁用） */
  disabled: boolean;
}>();

defineEmits<{
  'new-session': [];
  'switch-session': [sessionId: string];
  'delete-session': [sessionId: string];
}>();

/** 格式化时间戳为 MM/dd HH:mm */
function formatTime(time: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(time);
}
</script>
