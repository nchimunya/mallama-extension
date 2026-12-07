const PROVIDERS = {
    ollama: {
        name: 'Ollama',
        port: 11434,
        defaultBaseUrl: 'http://localhost:11434',
        urls: ['http://localhost:11434', 'http://127.0.0.1:11434'],
        apiType: 'ollama'
    },
    unsloth: {
        name: 'Unsloth',
        port: 8888,
        defaultBaseUrl: 'http://localhost:8888/v1',
        urls: ['http://localhost:8888/v1', 'http://127.0.0.1:8888/v1'],
        apiType: 'openai'
    }
};

const SD_URL = 'http://127.0.0.1:8188'; // ComfyUI Default

const statusEl = document.getElementById('connection-status');
const providerSelect = document.getElementById('provider-select');
const modelSelect = document.getElementById('model-select');
const clearChatBtn = document.getElementById('clear-chat-btn');
const settingsBtn = document.getElementById('settings-btn');
const settingsPanel = document.getElementById('settings-panel');
const settingsProviderName = document.getElementById('settings-provider-name');
const baseUrlInput = document.getElementById('base-url-input');
const apiKeyInput = document.getElementById('api-key-input');
const saveSettingsBtn = document.getElementById('save-settings-btn');
const resetSettingsBtn = document.getElementById('reset-settings-btn');
const chatHistory = document.getElementById('chat-history');
const welcomeMessage = document.getElementById('welcome-message');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');

const CHAT_STORAGE_KEY = 'chatMessages';

let currentProvider = 'ollama';
let activeBaseUrl = null;
let currentModel = '';
let isGenerating = false;
let messageHistory = [];

function getDownloadFilename(imageUrl, fallback = 'generated-image.png') {
    try {
        const parsed = new URL(imageUrl);
        return parsed.searchParams.get('filename') || fallback;
    } catch {
        return fallback;
    }
}

async function downloadImage(imageUrl, filename) {
    try {
        const response = await fetch(imageUrl);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename || getDownloadFilename(imageUrl);
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(blobUrl);
    } catch (error) {
        console.error('Image download failed:', error);
        window.open(imageUrl, '_blank', 'noopener,noreferrer');
    }
}

function renderImageMessage(botDiv, imageUrl, altText, filename) {
    botDiv.textContent = '';
    const img = document.createElement('img');
    img.src = imageUrl;
    img.classList.add('chat-image');
    img.alt = altText || 'Generated image';
    img.onerror = () => {
        botDiv.textContent = altText || 'Image unavailable (ensure ComfyUI is running on port 8188).';
    };

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'download-image-btn';
    downloadBtn.textContent = 'Download Image';
    downloadBtn.addEventListener('click', () => {
        downloadImage(imageUrl, filename || getDownloadFilename(imageUrl));
    });

    botDiv.appendChild(img);
    botDiv.appendChild(downloadBtn);
}

async function loadChatHistory() {
    let savedMessages = [];
    try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            const result = await chrome.storage.local.get([CHAT_STORAGE_KEY]);
            if (Array.isArray(result[CHAT_STORAGE_KEY])) {
                savedMessages = result[CHAT_STORAGE_KEY];
            }
        } else {
            const raw = localStorage.getItem(CHAT_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    savedMessages = parsed;
                }
            }
        }
    } catch (e) {
        console.warn('Failed to load chat history:', e);
    }

    messageHistory = savedMessages.filter(
        (m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
    );

    if (messageHistory.length > 0 && welcomeMessage) {
        welcomeMessage.style.display = 'none';
    }

    for (const msg of messageHistory) {
        if (msg.role === 'user') {
            appendMessage('user', msg.content);
        } else if (msg.imageUrl) {
            const botDiv = appendMessage('bot', '');
            renderImageMessage(botDiv, msg.imageUrl, msg.content);
        } else {
            appendMessage('bot', msg.content);
        }
    }
    chatHistory.scrollTop = chatHistory.scrollHeight;
}

async function saveChatHistory() {
    try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            await chrome.storage.local.set({ [CHAT_STORAGE_KEY]: messageHistory });
        } else {
            localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messageHistory));
        }
    } catch (e) {
        console.warn('Failed to save chat history:', e);
    }
}

async function clearChatHistory() {
    if (isGenerating) return;
    messageHistory = [];
    await saveChatHistory();

    Array.from(chatHistory.children).forEach((child) => {
        if (child !== welcomeMessage) {
            child.remove();
        }
    });
    if (welcomeMessage) {
        welcomeMessage.style.display = '';
    }
}

function getApiMessages() {
    return messageHistory.map(({ role, content }) => ({ role, content }));
}

function getModelStorageKey(provider) {
    return `lastModel_${provider}`;
}

function getConfigStorageKey(provider) {
    return `providerConfig_${provider}`;
}

function getProviderConfig(provider) {
    try {
        const raw = localStorage.getItem(getConfigStorageKey(provider));
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim().replace(/\/+$/, '') : '',
                apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : ''
            };
        }
    } catch (e) {
        console.warn('Failed to parse saved provider config:', e);
    }
    return { baseUrl: '', apiKey: '' };
}

function getAuthHeaders(provider, extraHeaders = {}) {
    const { apiKey } = getProviderConfig(provider);
    if (apiKey) {
        return { ...extraHeaders, Authorization: `Bearer ${apiKey}` };
    }
    return extraHeaders;
}

function buildOpenAIUrl(baseUrl, path) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    return cleanBase.endsWith('/v1') ? `${cleanBase}${path}` : `${cleanBase}/v1${path}`;
}

function syncSettingsInputs() {
    const provider = PROVIDERS[currentProvider];
    const config = getProviderConfig(currentProvider);
    settingsProviderName.textContent = provider.name;
    baseUrlInput.placeholder = provider.defaultBaseUrl;
    baseUrlInput.value = config.baseUrl || (currentProvider === 'unsloth' ? provider.defaultBaseUrl : '');
    apiKeyInput.value = config.apiKey;
}

// Check connection on load
document.addEventListener('DOMContentLoaded', async () => {
    await loadChatHistory();

    const savedProvider = localStorage.getItem('lastProvider');
    if (savedProvider && PROVIDERS[savedProvider]) {
        currentProvider = savedProvider;
    }
    providerSelect.value = currentProvider;

    currentModel = localStorage.getItem(getModelStorageKey(currentProvider)) || '';
    syncSettingsInputs();
    const isOnline = await checkProviderStatus({ silentOnOffline: currentProvider === 'ollama' });
    if (!isOnline && currentProvider === 'ollama') {
        currentProvider = 'unsloth';
        providerSelect.value = currentProvider;
        currentModel = localStorage.getItem(getModelStorageKey(currentProvider)) || '';
        syncSettingsInputs();
        await checkProviderStatus();
    }
});

async function checkProviderStatus({ silentOnOffline = false } = {}) {
    const provider = PROVIDERS[currentProvider];
    const config = getProviderConfig(currentProvider);
    const candidateUrls = config.baseUrl ? [config.baseUrl] : provider.urls;

    activeBaseUrl = null;
    statusEl.textContent = 'Checking...';
    statusEl.className = 'offline';
    modelSelect.innerHTML = '<option value="" disabled selected>Select Model</option>';
    modelSelect.disabled = true;
    userInput.disabled = false;
    sendBtn.disabled = isGenerating;

    for (const url of candidateUrls) {
        try {
            const headers = getAuthHeaders(currentProvider);
            if (provider.apiType === 'ollama') {
                const response = await fetch(`${url}/`, { headers });
                if (response.ok) {
                    activeBaseUrl = url;
                    statusEl.textContent = 'Online';
                    statusEl.className = 'online';
                    await fetchOllamaModels();
                    return true;
                }
            } else {
                const response = await fetch(buildOpenAIUrl(url, '/models'), { headers });
                if (response.ok) {
                    activeBaseUrl = url;
                    statusEl.textContent = 'Online';
                    statusEl.className = 'online';
                    const data = await response.json();
                    const models = extractOpenAIModels(data);
                    populateModels(models);
                    return true;
                }
            }
        } catch (error) {
            console.warn(`Connection check failed for ${provider.name} at ${url}:`, error);
        }
    }

    statusEl.textContent = 'Offline';
    statusEl.className = 'offline';
    if (!silentOnOffline) {
        const targetInfo = config.baseUrl || `port ${provider.port}`;
        appendMessage('system', `Error: Could not connect to ${provider.name}. Make sure it is running on ${targetInfo} and allows connections.`);
    }
    return false;
}

function extractOpenAIModels(data) {
    if (data && Array.isArray(data.data)) {
        return data.data.map(model => model.id).filter(Boolean);
    }
    if (data && Array.isArray(data.models)) {
        return data.models.map(model => model.name || model.id).filter(Boolean);
    }
    return [];
}

async function fetchOllamaModels() {
    try {
        const response = await fetch(`${activeBaseUrl}/api/tags`, {
            headers: getAuthHeaders(currentProvider)
        });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        const models = (data.models || []).map(model => model.name).filter(Boolean);
        populateModels(models);
    } catch (error) {
        console.error('Failed to fetch models:', error);
        appendMessage('system', 'Failed to fetch models list.');
    }
}

function populateModels(models) {
    modelSelect.innerHTML = '<option value="" disabled selected>Select Model</option>';

    if (models.length > 0) {
        models.forEach(modelName => {
            const option = document.createElement('option');
            option.value = modelName;
            option.textContent = modelName;
            modelSelect.appendChild(option);
        });

        modelSelect.disabled = false;
        userInput.disabled = false;
        sendBtn.disabled = false;

        if (currentModel && models.includes(currentModel)) {
            modelSelect.value = currentModel;
        } else if (models.length === 1) {
            currentModel = models[0];
            modelSelect.value = currentModel;
            localStorage.setItem(getModelStorageKey(currentProvider), currentModel);
        } else {
            currentModel = '';
        }
    } else {
        currentModel = '';
        const hint = currentProvider === 'ollama'
            ? 'No models found. Run `ollama pull <model>` in your terminal.'
            : 'No models found on Unsloth server (port 8888).';
        appendMessage('system', hint);
    }
}

providerSelect.addEventListener('change', async (e) => {
    if (isGenerating) return;
    currentProvider = e.target.value;
    localStorage.setItem('lastProvider', currentProvider);
    currentModel = localStorage.getItem(getModelStorageKey(currentProvider)) || '';
    syncSettingsInputs();
    await checkProviderStatus();
});

clearChatBtn.addEventListener('click', clearChatHistory);

settingsBtn.addEventListener('click', () => {
    syncSettingsInputs();
    settingsPanel.classList.toggle('hidden');
});

saveSettingsBtn.addEventListener('click', async () => {
    const rawBaseUrl = baseUrlInput.value.trim().replace(/\/+$/, '');
    if (rawBaseUrl) {
        try {
            const parsed = new URL(rawBaseUrl);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                throw new Error('Unsupported protocol');
            }
        } catch (e) {
            appendMessage('system', 'Invalid Base URL. Please enter a valid http:// or https:// URL.');
            return;
        }
    }

    const config = {
        baseUrl: rawBaseUrl,
        apiKey: apiKeyInput.value.trim()
    };
    localStorage.setItem(getConfigStorageKey(currentProvider), JSON.stringify(config));
    settingsPanel.classList.add('hidden');
    await checkProviderStatus();
});

resetSettingsBtn.addEventListener('click', async () => {
    localStorage.removeItem(getConfigStorageKey(currentProvider));
    syncSettingsInputs();
    settingsPanel.classList.add('hidden');
    await checkProviderStatus();
});

modelSelect.addEventListener('change', (e) => {
    currentModel = e.target.value;
    localStorage.setItem(getModelStorageKey(currentProvider), currentModel);
});

userInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        sendMessage();
    }
});

sendBtn.addEventListener('click', sendMessage);

async function sendMessage() {
    const text = userInput.value.trim();
    if (!text || isGenerating) return;

    const isImageCommand = text.toLowerCase() === '/img' || text.toLowerCase().startsWith('/img ');
    if (isImageCommand) {
        const prompt = text.substring(4).trim();
        if (!prompt) {
            appendMessage('system', 'Usage: /img <prompt>');
            return;
        }
        userInput.value = '';
        appendMessage('user', text);
        messageHistory.push({ role: 'user', content: text });
        if (welcomeMessage) {
            welcomeMessage.style.display = 'none';
        }
        await saveChatHistory();
        await generateImage(prompt);
        return;
    }

    if (!activeBaseUrl || !currentModel) {
        appendMessage('system', 'Error: No chat provider/model is connected. Select an online provider and model, or use /img <prompt> for ComfyUI.');
        return;
    }

    userInput.value = '';

    appendMessage('user', text);
    messageHistory.push({ role: 'user', content: text });
    if (welcomeMessage) {
        welcomeMessage.style.display = 'none';
    }
    await saveChatHistory();

    const provider = PROVIDERS[currentProvider];
    isGenerating = true;
    sendBtn.disabled = true;
    providerSelect.disabled = true;
    modelSelect.disabled = true;
    clearChatBtn.disabled = true;

    const botMessageDiv = appendMessage('bot', 'Thinking...');
    let fullResponse = '';

    try {
        const endpoint = provider.apiType === 'ollama'
            ? `${activeBaseUrl}/api/chat`
            : buildOpenAIUrl(activeBaseUrl, '/chat/completions');

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: getAuthHeaders(currentProvider, {
                'Content-Type': 'application/json',
            }),
            body: JSON.stringify({
                model: currentModel,
                messages: getApiMessages(),
                stream: true
            })
        });

        if (!response.ok) {
            let errorMsg = 'Generation failed';
            try {
                const errorData = await response.text();
                errorMsg = `Error ${response.status}: ${errorData || response.statusText}`;
            } catch (e) {
                errorMsg = `Error ${response.status}: ${response.statusText}`;
            }
            throw new Error(errorMsg);
        }

        const contentType = response.headers.get('content-type') || '';
        if (provider.apiType === 'openai' && contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
            const data = await response.json();
            fullResponse = data.choices?.[0]?.message?.content || '';
            botMessageDiv.textContent = fullResponse || '(Empty response)';
            chatHistory.scrollTop = chatHistory.scrollHeight;
        } else {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let isFirstChunk = true;

            const processLine = (rawLine) => {
                const line = rawLine.trim();
                if (!line) return;

                if (provider.apiType === 'ollama') {
                    const json = JSON.parse(line);
                    if (json.message && json.message.content) {
                        if (isFirstChunk) {
                            botMessageDiv.textContent = '';
                            isFirstChunk = false;
                        }
                        fullResponse += json.message.content;
                        botMessageDiv.textContent = fullResponse;
                        chatHistory.scrollTop = chatHistory.scrollHeight;
                    }
                } else {
                    const payload = line.startsWith('data:') ? line.slice(5).trim() : line;
                    if (!payload || payload === '[DONE]') return;

                    const json = JSON.parse(payload);
                    const delta = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? '';
                    if (delta) {
                        if (isFirstChunk) {
                            botMessageDiv.textContent = '';
                            isFirstChunk = false;
                        }
                        fullResponse += delta;
                        botMessageDiv.textContent = fullResponse;
                        chatHistory.scrollTop = chatHistory.scrollHeight;
                    }
                }
            };

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() || '';

                for (const line of lines) {
                    try {
                        processLine(line);
                    } catch (e) {
                        console.error('Error parsing stream line:', e);
                    }
                }
            }

            if (buffer.trim()) {
                try {
                    processLine(buffer);
                } catch (e) {
                    console.error('Error parsing trailing stream buffer:', e);
                }
            }
        }

        if (fullResponse) {
            messageHistory.push({ role: 'assistant', content: fullResponse });
            await saveChatHistory();
        }
    } catch (error) {
        botMessageDiv.textContent = 'Error: ' + (error.message || 'Unknown error');
        botMessageDiv.classList.add('warning-message');
    } finally {
        isGenerating = false;
        sendBtn.disabled = false;
        providerSelect.disabled = false;
        modelSelect.disabled = false;
        clearChatBtn.disabled = false;
        userInput.focus();
    }
}

function appendMessage(sender, text) {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('message');
    if (sender === 'user') msgDiv.classList.add('user-message');
    else if (sender === 'bot') msgDiv.classList.add('bot-message');
    else msgDiv.classList.add('warning-message'); // system
    
    msgDiv.textContent = text;
    chatHistory.appendChild(msgDiv);
    chatHistory.scrollTop = chatHistory.scrollHeight;
    return msgDiv;
}

async function fetchComfyOptions(nodeType, inputName) {
    try {
        const response = await fetch(`${SD_URL}/object_info/${nodeType}`);
        if (!response.ok) return [];
        const data = await response.json();
        const list = data?.[nodeType]?.input?.required?.[inputName]?.[0];
        return Array.isArray(list) ? list : [];
    } catch (e) {
        console.warn(`Failed to load ${nodeType} options:`, e);
        return [];
    }
}

async function buildComfyWorkflow(prompt) {
    const [checkpoints, unets, clips, vaes] = await Promise.all([
        fetchComfyOptions('CheckpointLoaderSimple', 'ckpt_name'),
        fetchComfyOptions('UNETLoader', 'unet_name'),
        fetchComfyOptions('CLIPLoader', 'clip_name'),
        fetchComfyOptions('VAELoader', 'vae_name')
    ]);

    const zImageUnet = unets.find((u) => /z_image/i.test(u));
    const qwenClip = clips.find((c) => /qwen/i.test(c));
    const imageVae = vaes.find((v) => v === 'ae.safetensors') || vaes.find((v) => v !== 'pixel_space');

    if (zImageUnet && qwenClip && imageVae) {
        return {
            "1": {
                "inputs": {
                    "unet_name": zImageUnet,
                    "weight_dtype": "default"
                },
                "class_type": "UNETLoader"
            },
            "2": {
                "inputs": {
                    "clip_name": qwenClip,
                    "type": "lumina2",
                    "device": "default"
                },
                "class_type": "CLIPLoader"
            },
            "3": {
                "inputs": {
                    "vae_name": imageVae
                },
                "class_type": "VAELoader"
            },
            "4": {
                "inputs": {
                    "model": ["1", 0],
                    "shift": 3
                },
                "class_type": "ModelSamplingAuraFlow"
            },
            "5": {
                "inputs": {
                    "width": 1024,
                    "height": 1024,
                    "batch_size": 1
                },
                "class_type": "EmptySD3LatentImage"
            },
            "6": {
                "inputs": {
                    "text": prompt,
                    "clip": ["2", 0]
                },
                "class_type": "CLIPTextEncode"
            },
            "7": {
                "inputs": {
                    "text": "",
                    "clip": ["2", 0]
                },
                "class_type": "CLIPTextEncode"
            },
            "8": {
                "inputs": {
                    "seed": Math.floor(Math.random() * 1000000000),
                    "steps": 9,
                    "cfg": 1,
                    "sampler_name": "euler",
                    "scheduler": "simple",
                    "denoise": 1,
                    "model": ["4", 0],
                    "positive": ["6", 0],
                    "negative": ["7", 0],
                    "latent_image": ["5", 0]
                },
                "class_type": "KSampler"
            },
            "9": {
                "inputs": {
                    "samples": ["8", 0],
                    "vae": ["3", 0]
                },
                "class_type": "VAEDecode"
            },
            "10": {
                "inputs": {
                    "filename_prefix": "ComfyUI",
                    "images": ["9", 0]
                },
                "class_type": "SaveImage"
            }
        };
    }

    const imageCkpt = checkpoints.find((c) => !/^(ltx|wan|cogvideo|mochi|hunyuan_video)/i.test(c));
    if (!imageCkpt && unets.length > 0 && clips.length > 0 && imageVae) {
        return {
            "1": {
                "inputs": {
                    "unet_name": unets[0],
                    "weight_dtype": "default"
                },
                "class_type": "UNETLoader"
            },
            "2": {
                "inputs": {
                    "clip_name": clips[0],
                    "type": "stable_diffusion",
                    "device": "default"
                },
                "class_type": "CLIPLoader"
            },
            "3": {
                "inputs": {
                    "vae_name": imageVae
                },
                "class_type": "VAELoader"
            },
            "5": {
                "inputs": {
                    "width": 512,
                    "height": 512,
                    "batch_size": 1
                },
                "class_type": "EmptyLatentImage"
            },
            "6": {
                "inputs": {
                    "text": prompt,
                    "clip": ["2", 0]
                },
                "class_type": "CLIPTextEncode"
            },
            "7": {
                "inputs": {
                    "text": "text, watermark, bad quality",
                    "clip": ["2", 0]
                },
                "class_type": "CLIPTextEncode"
            },
            "8": {
                "inputs": {
                    "seed": Math.floor(Math.random() * 1000000000),
                    "steps": 20,
                    "cfg": 7,
                    "sampler_name": "euler",
                    "scheduler": "normal",
                    "denoise": 1,
                    "model": ["1", 0],
                    "positive": ["6", 0],
                    "negative": ["7", 0],
                    "latent_image": ["5", 0]
                },
                "class_type": "KSampler"
            },
            "9": {
                "inputs": {
                    "samples": ["8", 0],
                    "vae": ["3", 0]
                },
                "class_type": "VAEDecode"
            },
            "10": {
                "inputs": {
                    "filename_prefix": "ComfyUI",
                    "images": ["9", 0]
                },
                "class_type": "SaveImage"
            }
        };
    }

    const ckpt = imageCkpt || checkpoints[0] || 'v1-5-pruned-emaonly.ckpt';
    return {
        "3": {
            "inputs": {
                "seed": Math.floor(Math.random() * 1000000000),
                "steps": 20,
                "cfg": 8,
                "sampler_name": "euler",
                "scheduler": "normal",
                "denoise": 1,
                "model": ["4", 0],
                "positive": ["6", 0],
                "negative": ["7", 0],
                "latent_image": ["5", 0]
            },
            "class_type": "KSampler"
        },
        "4": {
            "inputs": {
                "ckpt_name": ckpt
            },
            "class_type": "CheckpointLoaderSimple"
        },
        "5": {
            "inputs": {
                "width": 512,
                "height": 512,
                "batch_size": 1
            },
            "class_type": "EmptyLatentImage"
        },
        "6": {
            "inputs": {
                "text": prompt,
                "clip": ["4", 1]
            },
            "class_type": "CLIPTextEncode"
        },
        "7": {
            "inputs": {
                "text": "text, watermark, bad quality",
                "clip": ["4", 1]
            },
            "class_type": "CLIPTextEncode"
        },
        "8": {
            "inputs": {
                "samples": ["3", 0],
                "vae": ["4", 2]
            },
            "class_type": "VAEDecode"
        },
        "9": {
            "inputs": {
                "filename_prefix": "ComfyUI",
                "images": ["8", 0]
            },
            "class_type": "SaveImage"
        }
    };
}

async function generateImage(prompt) {
    isGenerating = true;
    sendBtn.disabled = true;
    providerSelect.disabled = true;
    modelSelect.disabled = true;
    clearChatBtn.disabled = true;
    const botMessageDiv = appendMessage('bot', 'Generating image (ComfyUI)...');

    try {
        const workflow = await buildComfyWorkflow(prompt);

        const promptResponse = await fetch(`${SD_URL}/prompt`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: workflow })
        });

        if (!promptResponse.ok) {
            if (promptResponse.status === 403) {
                throw new Error('CORS Forbidden (403). ComfyUI is blocking the extension. Try running ComfyUI with: --listen --enable-cors-header');
            }
            const errText = await promptResponse.text().catch(() => '');
            throw new Error(`ComfyUI Error ${promptResponse.status}: ${errText || promptResponse.statusText}`);
        }

        const promptData = await promptResponse.json();
        const promptId = promptData.prompt_id;

        // 2. Poll for Status
        let isDone = false;
        let filename = '';
        let subfolder = '';
        let type = '';

        while (!isDone) {
            await new Promise(r => setTimeout(r, 1000)); // Wait 1s

            const historyResponse = await fetch(`${SD_URL}/history/${promptId}`);
            if (!historyResponse.ok) continue;

            const historyData = await historyResponse.json();
            const entry = historyData[promptId];
            if (!entry) continue;

            if (entry.status && entry.status.status_str === 'error') {
                const errEntry = (entry.status.messages || []).find((m) => m[0] === 'execution_error');
                const detail = errEntry?.[1]?.exception_message || 'ComfyUI execution failed.';
                throw new Error(detail.trim());
            }

            if (entry.outputs) {
                const outputs = entry.outputs;
                for (const nodeId in outputs) {
                    if (outputs[nodeId].images && outputs[nodeId].images.length > 0) {
                        const imgData = outputs[nodeId].images[0];
                        filename = imgData.filename;
                        subfolder = imgData.subfolder;
                        type = imgData.type;
                        isDone = true;
                        break;
                    }
                }
            }
        }

        // 3. Fetch Image
        if (filename) {
            const imageUrl = `${SD_URL}/view?filename=${encodeURIComponent(filename)}&subfolder=${encodeURIComponent(subfolder)}&type=${encodeURIComponent(type)}`;

            renderImageMessage(botMessageDiv, imageUrl, `[Generated Image: ${prompt}]`, filename);
            chatHistory.scrollTop = chatHistory.scrollHeight;
            messageHistory.push({
                role: 'assistant',
                content: `[Generated Image: ${prompt}]`,
                imageUrl
            });
            await saveChatHistory();
        } else {
            throw new Error('No image output found in history');
        }

    } catch (error) {
        botMessageDiv.textContent = 'Image Generation Error: ' + error.message + '. Ensure ComfyUI is running.';
        botMessageDiv.classList.add('warning-message');
    } finally {
        isGenerating = false;
        sendBtn.disabled = false;
        providerSelect.disabled = false;
        modelSelect.disabled = modelSelect.options.length <= 1;
        clearChatBtn.disabled = false;
        userInput.focus();
    }
}

