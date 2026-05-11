# MindChat

> A modern AI chat assistant built with Vue 3, Vite, Pinia, TypeScript and Express.

MindChat 是一个简洁现代的 AI 对话助手应用，聚焦以下核心能力：

- 流式响应与多轮上下文管理
- 基于 `MCP (Model Context Protocol)` 实现工具调用
- 语音输入与长会话性能优化
- 响应式设计，支持桌面与移动端

项目适合作为以下场景的参考实现：

- AI 对话产品原型
- Agent 工作台 / Copilot 类前端
- Vue 端大模型应用工程化实践

## Features

### Streaming Chat

- 基于 `fetch + ReadableStream + TextDecoder` 解析 SSE 数据流
- 支持逐 token 输出与生成中状态提示
- 支持手动中断回答生成

### Conversation Management

- 基于 Pinia 管理当前会话、消息列表与 UI 状态
- 支持新建、切换、删除会话
- 会话数据保存在本地 localStorage，刷新后仍可恢复

### Tool Calling

- 基于标准 `MCP (Model Context Protocol)` 暴露工具能力
- 服务端通过 MCP Client 连接独立 MCP Server，并将工具能力映射给模型
- 已打通「模型决策 → MCP 工具调用 → 结果回填 → 前端状态可视化」链路

### Voice Input

- 基于 Web Speech API 封装语音输入能力
- 提供 `idle / recording / processing` 三态状态管理
- 识别结果自动回填到输入框

### Performance

- 使用 `defineAsyncComponent` 延迟加载核心对话面板
- 使用 `vue-virtual-scroller` 优化长会话列表渲染性能
- 在高频消息更新场景下减少不必要的 DOM 压力

### Modern UI

- 简洁现代的设计风格
- 响应式布局，适配桌面与移动端
- 流畅的交互动画与状态反馈

## Tech Stack

### Frontend

- `Vue 3` - 渐进式 JavaScript 框架
- `Vite` - 下一代前端构建工具
- `Pinia` - Vue 状态管理
- `TypeScript` - 类型安全
- `vue-virtual-scroller` - 虚拟滚动
- `MarkdownIt` - Markdown 渲染
- `DOMPurify` - XSS 防护

### Backend

- `Express` - Node.js Web 框架
- `dotenv` - 环境变量管理
- `@modelcontextprotocol/sdk` - MCP 协议 SDK
- `Qwen Compatible API` - 大模型接口

## Built-in Tools

当前内置以下工具：

- `get_current_time` - 获取当前系统时间

## Project Structure

```text
.
├── server/                 # Express 后端、MCP Server 与 Qwen 对话逻辑
│   ├── index.js            # 主服务入口
│   └── mcp-server.js       # MCP Server 实现
├── src/
│   ├── components/         # 页面与业务组件
│   │   ├── App.vue         # 应用主组件
│   │   ├── ChatPanel.vue   # 对话面板
│   │   ├── MessageCard.vue # 消息卡片
│   │   ├── ComposerPanel.vue # 输入面板
│   │   ├── SessionPanel.vue # 会话列表
│   │   └── TopBar.vue      # 顶部工具栏
│   ├── composables/        # 组合式 Hooks
│   │   └── useSpeechRecognition.ts # 语音识别
│   ├── services/           # 服务层
│   │   ├── qwen.ts         # Qwen API 通信
│   │   └── markdown.ts     # Markdown 渲染
│   ├── stores/             # Pinia 状态管理
│   │   └── chat.ts         # 对话状态
│   ├── types/              # 类型定义
│   │   └── chat.ts         # 对话相关类型
│   ├── App.vue             # 应用入口组件
│   ├── main.ts             # 前端入口
│   └── styles.css          # 全局样式
├── .env.example            # 环境变量示例
├── package.json
└── README.md
```

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

复制 `.env.example` 为 `.env.local`：

```bash
cp .env.example .env.local
```

填写以下变量：

| Name | Description | Default |
| --- | --- | --- |
| `QWEN_API_KEY` | DashScope / Qwen API Key | - |
| `QWEN_BASE_URL` | Qwen compatible endpoint | `https://dashscope.aliyuncs.com/compatible-mode/v1` |
| `QWEN_MODEL` | Chat model name | `qwen-plus` |
| `SERVER_PORT` | Local server port | `8787` |

### 3. Start development server

```bash
npm run dev
```

默认启动后：

- Frontend: `http://localhost:5173/`
- Backend: `http://127.0.0.1:8787/`

### 4. Build for production

```bash
npm run build
```

## How It Works

### Streaming Response Flow

1. 前端向 `/api/chat/stream` 发起请求
2. 服务端调用 Qwen 对话接口
3. 前端持续读取 SSE 数据流并解析 token
4. UI 实时拼接并渲染生成内容

