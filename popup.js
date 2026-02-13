const OLLAMA_URL = 'http://localhost:11434';
const SD_URL = 'http://127.0.0.1:8188'; // ComfyUI Default
// Helper to fix CORS for ComfyUI - sometimes avoiding standard headers helps
const comfyHeaders = {
    // 'Content-Type': 'application/x-www-form-urlencoded', // simple request, avoids preflight in some cases
}; 

const statusEl = document.getElementById('connection-status');
const modelSelect = document.getElementById('model-select');
const chatHistory = document.getElementById('chat-history');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');

let currentModel = '';
let isGenerating = false;
let messageHistory = [];

// Check connection on load
document.addEventListener('DOMContentLoaded', async () => {
  await checkOllamaStatus();
  
  // Try to restore last used model
  const savedModel = localStorage.getItem('lastModel');
  if (savedModel) {
    currentModel = savedModel;
  }
});

async function checkOllamaStatus() {
  try {
    const response = await fetch(`${OLLAMA_URL}/`);
    if (response.ok) {
        statusEl.textContent = 'Online';
        statusEl.className = 'online';
        await fetchModels();
    } else {
        throw new Error('Ollama response not ok');
    }
  } catch (error) {
    statusEl.textContent = 'Offline';
    statusEl.className = 'offline';
    appendMessage('system', 'Error: Could not connect to Ollama. Make sure it is running on port 11434 and allows connections.');
    console.error(error);
  }
}

async function fetchModels() {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    const data = await response.json();
    
    modelSelect.innerHTML = '<option value="" disabled selected>Select Model</option>';
    
    if (data.models && data.models.length > 0) {
        data.models.forEach(model => {
            const option = document.createElement('option');
            option.value = model.name;
            option.textContent = model.name;
            modelSelect.appendChild(option);
        });

        // Enable controls
        modelSelect.disabled = false;
        userInput.disabled = false;
        sendBtn.disabled = false;

        // Auto-select if we have a saved model that exists in the list
        if (currentModel && data.models.some(m => m.name === currentModel)) {
            modelSelect.value = currentModel;
        }
    } else {
        appendMessage('system', 'No models found. Run `ollama pull <model>` in your terminal.');
    }
  } catch (error) {
    console.error('Failed to fetch models:', error);
    appendMessage('system', 'Failed to fetch models list.');
  }
}

modelSelect.addEventListener('change', (e) => {
    currentModel = e.target.value;
    localStorage.setItem('lastModel', currentModel);
});

userInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        sendMessage();
    }
});

sendBtn.addEventListener('click', sendMessage);

async function sendMessage() {
    const text = userInput.value.trim();
    if (!text || !currentModel || isGenerating) return;

    // Clear input
    userInput.value = '';
    
    // Add user message to UI
    appendMessage('user', text);
    messageHistory.push({ role: 'user', content: text });

    // Check for image generation command
    if (text.toLowerCase().startsWith('/img ')) {
        const prompt = text.substring(5).trim();
        if (prompt) {
            await generateImage(prompt);
            return;
        }
    }

    isGenerating = true;
    sendBtn.disabled = true;
    
    // Create bot message placeholder
    const botMessageDiv = appendMessage('bot', 'Thinking...');
    let fullResponse = '';
    
    try {
        const response = await fetch(`${OLLAMA_URL}/api/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: currentModel,
                messages: messageHistory,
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

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        
        // Clear "Thinking..." immediately
        let isFirstChunk = true;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');
            
            for (const line of lines) {
                if (!line.trim()) continue;
                try {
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
                    
                    if (json.done) {
                        messageHistory.push({ role: 'assistant', content: fullResponse });
                        isGenerating = false;
                        sendBtn.disabled = false;
                    }
                } catch (e) {
                    console.error('Error parsing JSON chunk', e);
                }
            }
        }

    } catch (error) {
        botMessageDiv.textContent = 'Error: ' + (error.message || 'Unknown error');
        botMessageDiv.classList.add('warning-message');
        isGenerating = false;
        sendBtn.disabled = false;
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

async function generateImage(prompt) {
    isGenerating = true;
    sendBtn.disabled = true;
    const botMessageDiv = appendMessage('bot', 'Generating image (ComfyUI)...');
    
    try {
        // 0. Get Checkpoint 
        let ckpt = 'v1-5-pruned-emaonly.ckpt'; // Fallback
        try {
            const response = await fetch(`${SD_URL}/object_info/CheckpointLoaderSimple`);
            if (response.ok) {
                 const data = await response.json();
                 if (data && data.CheckpointLoaderSimple && data.CheckpointLoaderSimple.input && data.CheckpointLoaderSimple.input.required && data.CheckpointLoaderSimple.input.required.ckpt_name) {
                     ckpt = data.CheckpointLoaderSimple.input.required.ckpt_name[0][0];
                 }
            }
        } catch (e) { console.warn('Checkpoint load failed', e); }

        // Minimal Default Workflow for ComfyUI
        // Note: Node IDs (3, 4, etc.) are standard in default workflows but might vary
        const workflow = {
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

        // 1. Queue Prompt - using plain text body to potentially bypass strict JSON options
        const promptResponse = await fetch(`${SD_URL}/prompt`, {
            method: 'POST',
            // Sometimes ComfyUI accepts simpler content types better, or just text/plain if it parses anyway.
            // But let's stick to JSON; usually the issue is the preflight.
            // If the user runs --enable-cors-header, Comfy adds Access-Control-Allow-Origin: *
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: workflow })
        });

        if (!promptResponse.ok) {
            if (promptResponse.status === 403) {
                 // Try to fallback to "no-cors" request for fire-and-forget, though reading response will fail.
                 // The best fix is still server-side args.
                 throw new Error('CORS Forbidden (403). ComfyUI is blocking the extension. Try running ComfyUI with: --listen --enable-cors-header');
            }
            throw new Error(`ComfyUI Error: ${promptResponse.status}`);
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
            if (historyData[promptId] && historyData[promptId].outputs) {
                // Find the output image (usually node 9)
                const outputs = historyData[promptId].outputs;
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
            const imageUrl = `${SD_URL}/view?filename=${filename}&subfolder=${subfolder}&type=${type}`;
            
            botMessageDiv.textContent = '';
            const img = document.createElement('img');
            img.src = imageUrl;
            img.classList.add('chat-image');
            botMessageDiv.appendChild(img);
            chatHistory.scrollTop = chatHistory.scrollHeight;
            messageHistory.push({ role: 'assistant', content: `[Generated Image: ${prompt}]` });
        } else {
            throw new Error('No image output found in history');
        }

    } catch (error) {
        botMessageDiv.textContent = 'Image Generation Error: ' + error.message + '. Ensure ComfyUI is running.';
        botMessageDiv.classList.add('warning-message');
    } finally {
        isGenerating = false;
        sendBtn.disabled = false;
        userInput.focus();
    }
}

