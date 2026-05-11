/**
 * markdown.ts - Markdown 渲染服务
 *
 * 基于 markdown-it 解析 Markdown 文本，再通过 DOMPurify 进行 XSS 过滤，
 * 最终返回安全的 HTML 字符串供组件通过 v-html 渲染。
 *
 * 设计要点：
 * - html: false —— 禁止原始 HTML 标签，防止 XSS 注入
 * - linkify: true —— 自动识别 URL 并转为可点击链接
 * - breaks: true —— 换行符 \n 直接转为 <br>，适配聊天场景的短文本习惯
 */
import DOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true
});

/** 将 Markdown 文本渲染为经过 XSS 过滤的安全 HTML */
export function renderMarkdown(content: string) {
  return DOMPurify.sanitize(md.render(content));
}
