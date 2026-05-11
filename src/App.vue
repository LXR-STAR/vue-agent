<!--
  App.vue - 应用根组件

  整体布局采用左右分栏结构：
  - 左侧 sidebar：品牌标识、新建对话按钮、会话列表、设置入口
  - 右侧 main：顶部工具栏、对话面板、输入面板

  关键设计：
  - 移动端通过 sidebarOpen 控制侧边栏遮罩与滑出
  - ChatPanel 使用 defineAsyncComponent 实现懒加载
  - 语音输入通过 useSpeechRecognition Hook 集成
-->
<template>
  <main class="mind-chat-page">
    <!-- 移动端侧边栏遮罩层 -->
    <div v-if="store.sidebarOpen" class="mobile-mask" @click="store.closeSidebar"></div>

    <section class="app-layout">
      <!-- 左侧边栏 -->
      <aside class="sidebar-shell" :class="{ 'sidebar-open': store.sidebarOpen }">
        <!-- 移动端顶栏：关闭按钮 -->
        <div class="sidebar-topbar mobile-only">
          <button class="nav-icon-button" @click="store.closeSidebar">✕</button>
          <span>菜单</span>
        </div>

        <!-- 品牌标识区域 -->
        <div class="sidebar-branding">
          <div class="logo-glyph" aria-hidden="true">
            <span class="logo-core">M</span>
          </div>
          <div class="brand-copy">
            <p class="sidebar-overline">MindChat</p>
            <h2>MindChat</h2>
            <span class="brand-subline">智能对话助手</span>
          </div>
        </div>

        <!-- 新建对话按钮 -->
        <nav class="sidebar-nav">
          <button class="nav-entry nav-entry-primary" :disabled="store.isResponding" @click="store.startFreshConversation">
            <span class="btn-icon">✚</span>
            <span>发起新对话</span>
          </button>
        </nav>

        <!-- 会话列表组件 -->
        <SessionPanel
          :active-session-id="store.activeConversationId"
          :disabled="store.isResponding"
          :sessions="store.sessionList"
          @delete-session="store.deleteSession"
          @new-session="store.startFreshConversation"
          @switch-session="store.switchSession"
        />

        <!-- 底部设置入口 -->
        <div class="sidebar-footer">
          <button class="nav-entry">
            <span class="btn-icon">⚙</span>
            <span>设置</span>
          </button>
        </div>
      </aside>

      <!-- 右侧主内容区 -->
      <section class="main-shell">
        <!-- 顶部工具栏：会话信息、新对话、停止输出 -->
        <TopBar
          :conversation-id="store.activeConversationId"
          :disabled="store.isResponding"
          :is-responding="store.isResponding"
          :message-count="store.messageCount"
          @menu="store.toggleSidebar"
          @new-session="store.startFreshConversation"
          @stop="store.stopStreaming"
        />

        <!-- 对话面板（懒加载） -->
        <AsyncChatPanel :messages="store.messages" />

        <!-- 通知与错误提示横幅 -->
        <div v-if="store.noticeMessage" class="notice-banner">{{ store.noticeMessage }}</div>
        <div v-if="store.errorMessage" class="error-banner">{{ store.errorMessage }}</div>

        <!-- 输入面板：文本输入 + 语音输入 -->
        <ComposerPanel
          v-model="store.input"
          :disabled="store.isResponding"
          :voice-error="speech.error.value"
          :voice-status="speech.status.value"
          :voice-supported="speech.supported.value"
          @submit="store.sendMessage()"
          @voice="handleVoice"
        />
      </section>
    </section>
  </main>
</template>

<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import ComposerPanel from '@/components/ComposerPanel.vue';
import SessionPanel from '@/components/SessionPanel.vue';
import TopBar from '@/components/TopBar.vue';
import { useSpeechRecognition } from '@/composables/useSpeechRecognition';
import { useChatStore } from '@/stores/chat';

// 懒加载对话面板 —— 核心组件延迟加载，优化首屏性能
const AsyncChatPanel = defineAsyncComponent(() => import('@/components/ChatPanel.vue'));

const store = useChatStore();

// 初始化语音识别，识别结果自动回填到输入框
const speech = useSpeechRecognition((text) => {
  store.appendInput(text);
});

/** 语音按钮点击处理：录音中则停止，空闲则开始 */
function handleVoice() {
  if (speech.status.value === 'recording') {
    speech.stop();
    return;
  }

  if (speech.status.value === 'idle') {
    speech.start();
  }
}
</script>
