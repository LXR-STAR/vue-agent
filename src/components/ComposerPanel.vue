<!--
  ComposerPanel.vue - 输入面板组件

  核心职责：
  - 提供文本输入区域（textarea），支持 Enter 发送 / Shift+Enter 换行
  - 集成语音输入按钮，根据 voiceStatus 显示不同状态
  - 响应中时禁用发送按钮并显示"思考中…"

  交互设计：
  - textarea 自动高度由 CSS 控制
  - 语音按钮状态：idle → "语音输入" / recording → "停止录音" / processing → "识别中"
  - 发送按钮：disabled 时文案变为"思考中…"
-->
<template>
  <section class="composer-shell">
    <!-- 工具栏：语音输入等工具按钮 -->
    <div class="composer-toolbar">
      <div class="composer-toolbox">
        <button class="tool-button" :class="[`voice-${voiceStatus}`]" :disabled="!voiceSupported" @click="$emit('voice')">
          <span class="btn-icon">{{ voiceIcon }}</span>
          <span>{{ voiceButtonLabel }}</span>
        </button>
      </div>
    </div>

    <!-- 文本输入区域 -->
    <textarea
      :value="modelValue"
      class="composer-input"
      placeholder="输入消息，按 Enter 发送..."
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      @keydown.enter.exact.prevent="$emit('submit')"
    />

    <!-- 底部：快捷键提示 + 发送按钮 -->
    <div class="composer-footer">
      <p class="composer-hint">
        Enter 发送 · Shift + Enter 换行
        <span v-if="voiceError" class="error-text"> · {{ voiceError }}</span>
      </p>
      <button class="send-action" :disabled="disabled || !modelValue.trim()" @click="$emit('submit')">
        <span class="btn-icon">➤</span>
        <span>{{ disabled ? '思考中...' : '发送' }}</span>
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { VoiceStatus } from '@/composables/useSpeechRecognition';

const props = defineProps<{
  /** 输入框文本（v-model 绑定） */
  modelValue: string;
  /** 是否禁用输入（响应中时禁用） */
  disabled: boolean;
  /** 浏览器是否支持语音识别 */
  voiceSupported: boolean;
  /** 当前语音识别状态 */
  voiceStatus: VoiceStatus;
  /** 语音识别错误信息 */
  voiceError: string;
}>();

defineEmits<{
  'update:modelValue': [value: string];
  submit: [];
  voice: [];
}>();

/** 语音按钮文案，根据状态动态变化 */
const voiceButtonLabel = computed(() => {
  if (!props.voiceSupported) return '语音不可用';
  if (props.voiceStatus === 'recording') return '停止录音';
  if (props.voiceStatus === 'processing') return '识别中';
  return '语音输入';
});

/** 语音按钮图标 */
const voiceIcon = computed(() => {
  if (props.voiceStatus === 'recording') return '⏹';
  if (props.voiceStatus === 'processing') return '⋯';
  return '🎤';
});
</script>
