<p align="center">
  <img src="docs/mallama.jpg" alt="Mallama logo" width="200">
</p>

# Ollama & BYOK Local Chat Extension

A lightweight Chrome extension for chatting with a local **Ollama** instance or any **BYOK** (Bring Your Own Key) OpenAI-compatible API endpoint—with persistent chat history and optional local image generation via ComfyUI.

---

## Features

- **Provider Switcher**: Switch seamlessly between **Ollama** (`http://localhost:11434`) and **BYOK** OpenAI-compatible endpoints (defaults to `http://localhost:8888/v1`), with automatic fallback to BYOK if Ollama is offline.
- **Custom Configuration (BYOK)**: Click the gear icon (`⚙`) in the header to set a custom **Base URL** and optional **API Key** (sent as `Authorization: Bearer <key>`) per provider, so anyone with a Base URL and API key can use the extension.
- **Online Status & Model Discovery**: Checks provider availability and populates models automatically from `/api/tags` (Ollama) or `/v1/models` (BYOK).
- **Streaming Chat & Persistent History**: Streams responses in real time and saves your conversation across popup reopens (click `🗑` in the header to clear the chat).
- **Local Image Generation**: Generate images directly in chat with `/img <prompt>` using a local ComfyUI server.

---

## Prerequisites

| Component | Default Endpoint | Purpose |
| :--- | :--- | :--- |
| **Ollama** | `http://localhost:11434` | Local LLM chat |
| **BYOK (OpenAI-compatible)** | `http://localhost:8888/v1` | Any local or remote OpenAI-compatible API |
| **ComfyUI** *(optional)* | `http://127.0.0.1:8188` | Local image generation via `/img <prompt>` |

### 1. Ollama (Port 11434)
1. Download and install Ollama from [ollama.com](https://ollama.com).
2. Start the server and pull at least one model:
   ```bash
   ollama serve
   ollama pull gemma4
   ```
3. *(If you encounter connection or CORS errors)* Set `OLLAMA_ORIGINS="*"` in your environment variables and restart Ollama.

### 2. BYOK / OpenAI-Compatible Endpoint (Default Port 8888)
1. Run or point to any OpenAI-compatible API (local or remote) that exposes `/v1/models` and `/v1/chat/completions`.
2. Open Settings (`⚙`) in the extension header to customize the **Base URL** (defaults to `http://localhost:8888/v1`) and optional **API Key**.

### 3. ComfyUI *(Optional — Image Generation)*
1. Install [ComfyUI](https://github.com/comfyanonymous/ComfyUI) and ensure at least one checkpoint model is available.
2. Start ComfyUI on `http://127.0.0.1:8188`.
3. *(If you get a `403` CORS error)* Launch ComfyUI with:
   ```bash
   python main.py --listen --enable-cors-header
   ```

---

## Installation

1. Open Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** and select this folder (`Ollama-Extension`).
4. Pin the extension to your toolbar and click its icon to open the chat popup.

---

## Usage

- **Start Chatting**: When opened, the extension checks Ollama (`11434`) first and automatically falls back to BYOK (`8888`) if Ollama is offline. Select a model and send a message.
- **Configure BYOK**: Click `⚙` to enter a custom Base URL and optional Bearer API key, then click **Save & Connect** (or **Reset** to restore defaults).
- **Clear History**: Click `🗑` in the header to clear the saved conversation and start fresh.
- **Generate Images**: Type `/img <your prompt>` (for example, `/img a cyberpunk city at sunset`). This works independently of Ollama/BYOK—even if both chat providers are offline. The extension selects the first available ComfyUI checkpoint, runs a 512×512 20-step workflow on `http://127.0.0.1:8188`, and displays the result in chat with a **Download Image** button.
