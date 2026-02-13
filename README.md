# Ollama Local Chat Extension

A simple Chrome extension to chat with your local Ollama instance.

## Features
- **Online Status Check**: Verifies if `localhost:11434` is accessible.
- **Model Selection**: Automatically fetches available models from Ollama.
- **Chat Interface**: Simple chat UI similar to ChatGPT.
- **Context Awareness**: Maintains conversation history within the current session.
- **Image Generation**: Create images locally using Stable Diffusion (`/img <prompt>`).

## Prerequisites
### 1. Ollama (for Chat)
1.  **Install Ollama**: Download from [ollama.com](https://ollama.com).
2.  **Pull connection**: Ensure Ollama is running (`ollama serve`).
3.  **CORS Configuration**: By default, Chrome extensions might not need special configuration, but if you encounter connection issues, ensure Ollama allows origins.
    - Set environment variable: `OLLAMA_ORIGINS="*"`
    - Restart Ollama.

### 2. ComfyUI (for Images - Optional)
To generate images, you need a local ComfyUI installation.
1.  **Install ComfyUI**: Follow [instructions](https://github.com/comfyanonymous/ComfyUI).
2.  **Run it**: Default port is 8188. Ensure it is accessible at `http://127.0.0.1:8188`.
    - No special CORS flags typically needed for `localhost`, but if issues arise, run with `--listen`.

## Installation

## Installation
1.  Open Chrome and navigate to `chrome://extensions/`.
2.  Enable **Developer mode** (top right toggle).
3.  Click **Load unpacked**.
4.  Select this folder (`Ollama-Extension`).
5.  Pin the extension to your toolbar and click the icon to start chatting!

## Setup
- Ensure you have at least one model pulled (e.g., `ollama pull llama3`).
- Open the extension popup. It should say "Online" and let you pick a model.
