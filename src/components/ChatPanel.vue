<!--
  ChatPanel.vue - 对话面板组件

  核心职责：
  - 展示消息列表，支持空状态引导页
  - 使用 vue-virtual-scroller 实现虚拟滚动，优化长对话性能
  - 监听消息变化自动滚动到底部

  虚拟滚动原理：
  - DynamicScroller 只渲染可视区域内的消息 DOM
  - min-item-size 提供最小行高估算，用于计算滚动条
  - size-dependencies 声明影响行高的数据字段，变化时重新测量
-->
<template>
  <section class="conversation-shell">
    <!-- 空状态：只有欢迎消息时显示引导页 -->
    <div v-if="messages.length <= 1" class="conversation-empty">
      <div class="empty-hero">
        <div class="hero-chip">MindChat</div>
        <h2>今天想聊点什么？</h2>
        <p>我是你的智能对话助手，可以回答问题、提供建议、陪你聊天。</p>
      </div>
    </div>

    <!-- 消息列表：虚拟滚动 -->
    <DynamicScroller
      v-else
      ref="scrollerRef"
      class="conversation-scroller"
      :items="messages"
      :min-item-size="120"
      key-field="id"
    >
      <template #default="{ item, index, active }">
        <DynamicScrollerItem
          :item="item"
          :active="active"
          :size-dependencies="[item.content, JSON.stringify(item.tools || [])]"
          :data-index="index"
        >
          <MessageCard :message="item" />
        </DynamicScrollerItem>
      </template>
    </DynamicScroller>
  </section>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { DynamicScroller, DynamicScrollerItem } from 'vue-virtual-scroller';
import type { ChatMessage } from '@/types/chat';
import MessageCard from './MessageCard.vue';

const props = defineProps<{
  messages: ChatMessage[];
}>();

/** 虚拟滚动器实例引用 */
const scrollerRef = ref<any>(null);

/** 滚动到最后一条消息（新消息 / 流式更新时触发） */
async function scrollToBottom() {
  await nextTick();
  const lastIndex = props.messages.length - 1;
  if (lastIndex >= 0) {
    scrollerRef.value?.scrollToItem(lastIndex);
  }
}

// 监听消息内容变化，自动滚动到底部
// 监听 key 格式：id:contentLength:status，轻量判断消息是否变化
watch(
  () => props.messages.map((message) => `${message.id}:${message.content.length}:${message.status}`).join('|'),
  () => {
    scrollToBottom();
  },
  { immediate: true }
);
</script>
