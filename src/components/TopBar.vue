<!--
  TopBar.vue - 顶部工具栏组件

  核心职责：
  - 显示当前会话信息（会话 ID、消息数量）
  - 提供移动端菜单按钮（打开侧边栏）
  - 提供"新对话"和"停止输出"操作按钮

  布局：
  - 左侧：菜单按钮 + 会话标题
  - 右侧：菜单按钮 + 新对话 + 停止输出
-->
<template>
  <header class="topbar-shell">
    <div class="topbar-left">
      <!-- 移动端汉堡菜单按钮 -->
      <button class="nav-icon-button desktop-hidden" @click="$emit('menu')">
        <span class="icon">☰</span>
      </button>
      <div class="topbar-title-group">
        <h1>MindChat</h1>
        <!-- 会话摘要信息 -->
        <p>{{ titleText }}</p>
      </div>
    </div>

    <div class="topbar-right">
      <!-- 新建对话按钮 -->
      <button class="topbar-chip" :disabled="disabled" @click="$emit('new-session')">
        <span class="btn-icon">✚</span>
        <span>新对话</span>
      </button>
      <!-- 停止输出按钮（仅在响应中可用） -->
      <button class="topbar-chip stop-chip" :disabled="!isResponding" @click="$emit('stop')">
        <span class="btn-icon">■</span>
        <span>停止</span>
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  /** 当前会话 ID */
  conversationId: string;
  /** 当前会话消息数量 */
  messageCount: number;
  /** 是否正在响应中 */
  isResponding: boolean;
  /** 是否禁用操作按钮 */
  disabled: boolean;
}>();

defineEmits<{
  menu: [];
  stop: [];
  'new-session': [];
}>();

/** 顶栏标题文本：显示会话 ID 前 8 位和消息数量 */
const titleText = computed(
  () => `会话 ${props.conversationId.slice(0, 8)} · ${props.messageCount} 条消息`
);
</script>
