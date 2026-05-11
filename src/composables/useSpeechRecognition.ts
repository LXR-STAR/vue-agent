/**
 * useSpeechRecognition.ts - 语音输入组合式 Hook
 *
 * 基于 Web Speech API（SpeechRecognition / webkitSpeechRecognition）封装语音识别能力，
 * 提供 idle → recording → processing 三态状态管理。
 *
 * 使用方式：
 *   const speech = useSpeechRecognition((text) => { input.value = text; });
 *   speech.start();  // 开始录音
 *   speech.stop();   // 停止录音
 *
 * 注意事项：
 * - 仅在支持 SpeechRecognition 的浏览器中可用（主要是 Chrome）
 * - 识别结果会通过 onText 回调自动回填到输入框
 * - 每次识别为单次模式（continuous: false），不会持续监听
 */
import { computed, ref } from 'vue';

/** 语音识别三态：idle（空闲）、recording（录音中）、processing（识别处理中） */
export type VoiceStatus = 'idle' | 'recording' | 'processing';

/**
 * 创建语音识别实例
 *
 * @param onText - 识别结果回调，接收识别出的文本
 * @returns 语音识别控制对象
 */
export function useSpeechRecognition(onText: (text: string) => void) {
  /** 当前识别状态 */
  const status = ref<VoiceStatus>('idle');
  /** 错误信息 */
  const error = ref('');
  /** SpeechRecognition 实例引用 */
  let recognition: SpeechRecognition | null = null;

  /** 浏览器是否支持语音识别 */
  const supported = computed(() => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition));

  /** 停止录音，状态转为 processing */
  const stop = () => {
    recognition?.stop();
    status.value = 'processing';
  };

  /** 开始录音并启动语音识别 */
  const start = () => {
    error.value = '';

    const SpeechRecognitionConstructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionConstructor) {
      error.value = '当前浏览器不支持语音识别';
      return;
    }

    recognition = new SpeechRecognitionConstructor();
    recognition.lang = 'zh-CN';         // 中文识别
    recognition.continuous = false;      // 单次识别模式
    recognition.interimResults = true;   // 返回中间结果，提升体验

    // 识别结果回调 —— 拼接所有结果片段并回填
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join('');

      if (transcript.trim()) {
        onText(transcript.trim());
      }
    };

    // 识别错误回调
    recognition.onerror = (event) => {
      error.value = `语音识别失败：${event.error}`;
      status.value = 'idle';
    };

    // 识别结束回调 —— 无论成功失败都回到 idle
    recognition.onend = () => {
      status.value = 'idle';
    };

    recognition.start();
    status.value = 'recording';
  };

  return {
    error,
    start,
    status,
    stop,
    supported
  };
}
