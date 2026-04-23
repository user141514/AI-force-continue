// AI Force Continue - Content Script
// 手动续写模式：选择模板或自定义提示，然后安全地发送到当前聊天页面。

(function () {
    'use strict';

    const STORAGE_KEY = 'forceContinueConfig';
    const PROMPT_TEMPLATES = [
        {
            id: 'continue',
            label: '继续展开',
            prompt: '继续，紧接上文展开，不要重复前文。'
        },
        {
            id: 'deeper',
            label: '讲得更深入',
            prompt: '我想知道更多，请在上文基础上继续展开，并讲得更深入一些。'
        },
        {
            id: 'simpler',
            label: '讲得更通俗',
            prompt: '请继续展开，并讲得更通俗易懂一些，尽量少用术语。'
        },
        {
            id: 'examples',
            label: '补充例子',
            prompt: '请继续，并补充更多具体例子、类比或使用场景。'
        },
        {
            id: 'custom',
            label: '自定义输入',
            prompt: ''
        }
    ];

    const DEFAULT_CONFIG = {
        promptTemplate: 'continue',
        customPrompt: ''
    };

    const platformDetectors = {
        chatgpt: {
            name: 'ChatGPT',
            matchesHost: (host) => (
                host === 'chatgpt.com' ||
                host.endsWith('.chatgpt.com') ||
                host === 'chat.openai.com' ||
                host.endsWith('.chat.openai.com')
            ),
            inputSelectors: [
                '#prompt-textarea',
                'textarea#prompt-textarea',
                'div#prompt-textarea',
                'form textarea',
                'form div[contenteditable="true"]',
                'textarea[placeholder*="Message"]'
            ],
            sendButtonSelectors: [
                'button[data-testid="send-button"]',
                'button[aria-label*="Send"]',
                'button[aria-label*="发送"]',
                'form button[type="submit"]'
            ]
        },
        gemini: {
            name: 'Gemini',
            matchesHost: (host) => host === 'gemini.google.com' || host.endsWith('.gemini.google.com'),
            inputSelectors: [
                'div[role="textbox"][contenteditable="true"]',
                'rich-textarea div[contenteditable="true"]',
                'div[contenteditable="true"][data-placeholder]',
                'form div[contenteditable="true"]',
                'textarea'
            ],
            sendButtonSelectors: [
                'button[aria-label*="Send"]',
                'button[aria-label*="发送"]',
                'button[mattooltip*="Send"]',
                'button[data-test-id*="send"]',
                'form button[type="submit"]'
            ]
        },
        claude: {
            name: 'Claude',
            matchesHost: (host) => host === 'claude.ai' || host.endsWith('.claude.ai'),
            inputSelectors: [
                'form div[contenteditable="true"]',
                'fieldset div[contenteditable="true"]',
                'div[contenteditable="true"]'
            ],
            sendButtonSelectors: [
                'button[aria-label="Send Message"]',
                'button[aria-label*="Send"]',
                'form button[type="submit"]'
            ]
        },
        kimi: {
            name: 'Kimi',
            matchesHost: (host) => (
                host === 'www.kimi.com' ||
                host === 'kimi.com' ||
                host.endsWith('.kimi.com') ||
                host === 'kimi.moonshot.cn' ||
                host.endsWith('.kimi.moonshot.cn')
            ),
            inputSelectors: [
                '.chat-input textarea',
                'form textarea',
                'textarea',
                'div[contenteditable="true"]'
            ],
            sendButtonSelectors: [
                '.send-btn',
                'button[aria-label*="发送"]',
                'form button[type="submit"]'
            ]
        },
        deepseek: {
            name: 'DeepSeek',
            matchesHost: (host) => host === 'chat.deepseek.com' || host.endsWith('.deepseek.com'),
            inputSelectors: [
                'textarea[placeholder*="问"]',
                'form textarea',
                'textarea',
                'div[contenteditable="true"]'
            ],
            sendButtonSelectors: [
                '.send-icon-btn',
                'button[aria-label*="发送"]',
                'form button[type="submit"]'
            ]
        },
        tongyi: {
            name: '通义千问',
            matchesHost: (host) => (
                host === 'www.qianwen.com' ||
                host === 'qianwen.com' ||
                host.endsWith('.qianwen.com') ||
                host === 'tongyi.aliyun.com' ||
                host.endsWith('.tongyi.aliyun.com')
            ),
            inputSelectors: [
                '.chat-input textarea',
                'form textarea',
                'textarea',
                'div[contenteditable="true"]'
            ],
            sendButtonSelectors: [
                '.submit-btn',
                'button[aria-label*="发送"]',
                'form button[type="submit"]'
            ]
        },
        yiyan: {
            name: '文心一言',
            matchesHost: (host) => host === 'yiyan.baidu.com' || host.endsWith('.yiyan.baidu.com'),
            inputSelectors: [
                '.input-area textarea',
                'form textarea',
                'textarea',
                'div[contenteditable="true"]'
            ],
            sendButtonSelectors: [
                '.send-button',
                'button[aria-label*="发送"]',
                'form button[type="submit"]'
            ]
        }
    };

    const currentPlatform = detectPlatform();
    if (!currentPlatform) {
        return;
    }

    let config = { ...DEFAULT_CONFIG };
    const state = {
        statusMessage: '准备就绪',
        ui: null,
        promptSaveTimer: null
    };

    init();

    async function init() {
        config = await loadConfig();
        createFloatingPanel();
        registerRuntimeListeners();
        setStatus(`已连接 ${currentPlatform.name}`);
        updateFloatingPanel();
    }

    function detectPlatform() {
        const host = window.location.hostname.toLowerCase();
        for (const [key, platform] of Object.entries(platformDetectors)) {
            if (platform.matchesHost(host)) {
                return { key, ...platform };
            }
        }
        return null;
    }

    function loadConfig() {
        return new Promise((resolve) => {
            chrome.storage.sync.get([STORAGE_KEY], (result) => {
                resolve({ ...DEFAULT_CONFIG, ...(result[STORAGE_KEY] || {}) });
            });
        });
    }

    function persistConfig() {
        return new Promise((resolve) => {
            chrome.storage.sync.set({ [STORAGE_KEY]: config }, () => resolve());
        });
    }

    function scheduleConfigSave() {
        window.clearTimeout(state.promptSaveTimer);
        state.promptSaveTimer = window.setTimeout(() => {
            persistConfig();
        }, 250);
    }

    function registerRuntimeListeners() {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            if (message.type === 'CONFIG_UPDATE') {
                config = { ...config, ...message.config };
                updateFloatingPanel();
                sendResponse({ success: true });
                return true;
            }

            if (message.type === 'GET_STATUS') {
                sendResponse({
                    platform: currentPlatform.name,
                    statusMessage: state.statusMessage
                });
                return true;
            }

            return false;
        });
    }

    function getActivePrompt() {
        if (config.promptTemplate === 'custom') {
            return (config.customPrompt || '').trim();
        }

        const template = PROMPT_TEMPLATES.find((item) => item.id === config.promptTemplate);
        return template ? template.prompt : PROMPT_TEMPLATES[0].prompt;
    }

    function findComposerInput() {
        const directInput = findFirstInteractable(currentPlatform.inputSelectors);
        if (directInput) {
            return directInput;
        }

        const candidates = Array.from(document.querySelectorAll('textarea, div[contenteditable="true"]'))
            .filter((element) => isInteractable(element) && !isLikelyInternalPanelElement(element));

        if (!candidates.length) {
            return null;
        }

        candidates.sort((left, right) => {
            const leftRect = left.getBoundingClientRect();
            const rightRect = right.getBoundingClientRect();
            return (rightRect.top + rightRect.height) - (leftRect.top + leftRect.height);
        });

        return candidates[0];
    }

    function findSendButton(input) {
        const directButton = findFirstInteractable(currentPlatform.sendButtonSelectors);
        if (directButton) {
            return directButton;
        }

        if (!input) {
            return null;
        }

        const form = input.closest('form');
        if (form) {
            const formButton = findFirstInteractable([
                'button[type="submit"]',
                'button[aria-label*="Send"]',
                'button[aria-label*="发送"]'
            ], form);
            if (formButton) {
                return formButton;
            }
        }

        let parent = input.parentElement;
        for (let depth = 0; parent && depth < 4; depth += 1, parent = parent.parentElement) {
            const nearbyButtons = Array.from(parent.querySelectorAll('button')).filter((button) => isInteractable(button));
            const matchedButton = nearbyButtons.find((button) => {
                const ariaLabel = (button.getAttribute('aria-label') || '').toLowerCase();
                const title = (button.getAttribute('title') || '').toLowerCase();
                const text = (button.textContent || '').trim().toLowerCase();
                return (
                    ariaLabel.includes('send') ||
                    ariaLabel.includes('发送') ||
                    title.includes('send') ||
                    title.includes('发送') ||
                    text === '发送'
                );
            });

            if (matchedButton) {
                return matchedButton;
            }
        }

        return null;
    }

    function sendConfiguredPrompt() {
        const prompt = getActivePrompt();
        if (!prompt) {
            setStatus('请先选择模板或填写自定义提示');
            updateFloatingPanel();
            return false;
        }

        const input = findComposerInput();
        if (!input) {
            setStatus('当前页面没有可用的输入框');
            updateFloatingPanel();
            return false;
        }

        if (!isComposerEmpty(input)) {
            setStatus('聊天输入框里已有内容，已停止发送，避免覆盖');
            updateFloatingPanel();
            return false;
        }

        fillComposer(input, prompt);

        window.setTimeout(() => {
            if (submitComposer(input)) {
                setStatus('已发送当前续写提示');
            } else {
                setStatus('未能提交当前续写提示');
            }
            updateFloatingPanel();
        }, 120);

        return true;
    }

    function submitComposer(input) {
        const sendButton = findSendButton(input);
        if (isInteractable(sendButton)) {
            sendButton.click();
            return true;
        }

        return dispatchEnterSubmit(input);
    }

    function dispatchEnterSubmit(input) {
        if (!input) {
            return false;
        }

        input.focus();

        const eventOptions = {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true
        };

        const keydown = new KeyboardEvent('keydown', eventOptions);
        const keypress = new KeyboardEvent('keypress', eventOptions);
        const keyup = new KeyboardEvent('keyup', eventOptions);

        const accepted = input.dispatchEvent(keydown);
        input.dispatchEvent(keypress);
        input.dispatchEvent(keyup);

        return accepted;
    }

    function findFirstInteractable(selectors, root = document) {
        for (const selector of toSelectorList(selectors)) {
            const candidates = safeQuerySelectorAll(selector, root);
            for (const candidate of candidates) {
                if (isInteractable(candidate)) {
                    return candidate;
                }
            }
        }

        return null;
    }

    function toSelectorList(selectors) {
        if (!selectors) {
            return [];
        }

        return Array.isArray(selectors) ? selectors : [selectors];
    }

    function safeQuerySelectorAll(selector, root = document) {
        if (!selector) {
            return [];
        }

        try {
            return Array.from(root.querySelectorAll(selector));
        } catch (error) {
            return [];
        }
    }

    function isInteractable(element) {
        if (!element || element.disabled) {
            return false;
        }

        const style = window.getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden' && element.offsetParent !== null;
    }

    function isComposerEmpty(input) {
        if (input.tagName === 'TEXTAREA') {
            return !input.value.trim();
        }

        return !(input.textContent || '').trim();
    }

    function fillComposer(input, prompt) {
        input.focus();

        if (input.tagName === 'TEXTAREA') {
            const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
            if (setter) {
                setter.call(input, prompt);
            } else {
                input.value = prompt;
            }
            input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
            return;
        }

        input.textContent = '';

        const selection = window.getSelection();
        if (selection) {
            const range = document.createRange();
            range.selectNodeContents(input);
            range.collapse(true);
            selection.removeAllRanges();
            selection.addRange(range);
        }

        let inserted = false;
        try {
            inserted = document.execCommand('insertText', false, prompt);
        } catch (error) {
            inserted = false;
        }

        if (!inserted) {
            input.textContent = prompt;
        }

        input.dispatchEvent(new InputEvent('input', {
            bubbles: true,
            composed: true,
            inputType: 'insertText',
            data: prompt
        }));
    }

    function isLikelyInternalPanelElement(element) {
        return Boolean(element.closest('#ai-force-continue-root'));
    }

    function setStatus(message) {
        state.statusMessage = message;
    }

    function createFloatingPanel() {
        if (state.ui) {
            return;
        }

        const host = document.createElement('div');
        host.id = 'ai-force-continue-root';
        document.documentElement.appendChild(host);

        const optionsHtml = PROMPT_TEMPLATES.map((template) => (
            `<option value="${template.id}">${template.label}</option>`
        )).join('');

        const shadow = host.attachShadow({ mode: 'open' });
        shadow.innerHTML = `
            <style>
                :host { all: initial; }
                .panel {
                    position: fixed;
                    right: 20px;
                    bottom: 20px;
                    width: 320px;
                    padding: 14px;
                    border-radius: 16px;
                    background: rgba(14, 18, 34, 0.94);
                    color: #f8fafc;
                    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.28);
                    border: 1px solid rgba(148, 163, 184, 0.18);
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                    z-index: 2147483647;
                    backdrop-filter: blur(10px);
                }
                .panel.hidden { display: none; }
                .chip {
                    position: fixed;
                    right: 20px;
                    bottom: 20px;
                    display: inline-flex;
                    align-items: center;
                    padding: 10px 14px;
                    border-radius: 999px;
                    background: rgba(14, 18, 34, 0.94);
                    color: #f8fafc;
                    border: 1px solid rgba(148, 163, 184, 0.18);
                    font: 600 13px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.22);
                    cursor: pointer;
                    z-index: 2147483647;
                }
                .chip.hidden { display: none; }
                .top {
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: 12px;
                }
                .title {
                    font-size: 14px;
                    font-weight: 700;
                    margin: 0;
                }
                .subtitle {
                    margin-top: 4px;
                    font-size: 12px;
                    color: #cbd5e1;
                }
                .icon-btn {
                    border: 0;
                    background: rgba(255, 255, 255, 0.08);
                    color: #e2e8f0;
                    width: 28px;
                    height: 28px;
                    border-radius: 999px;
                    cursor: pointer;
                    font-size: 16px;
                }
                .status, .help {
                    margin-top: 12px;
                    padding: 10px 12px;
                    border-radius: 12px;
                    font-size: 12px;
                    line-height: 1.5;
                }
                .status { background: rgba(148, 163, 184, 0.12); }
                .help {
                    background: rgba(59, 130, 246, 0.14);
                    color: #dbeafe;
                }
                .label {
                    display: block;
                    margin-top: 12px;
                    margin-bottom: 6px;
                    font-size: 12px;
                    color: #cbd5e1;
                }
                .select, .textarea {
                    width: 100%;
                    border: 1px solid rgba(148, 163, 184, 0.22);
                    border-radius: 12px;
                    background: rgba(15, 23, 42, 0.72);
                    color: #f8fafc;
                    padding: 10px 12px;
                    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                }
                .textarea {
                    min-height: 84px;
                    resize: vertical;
                    margin-top: 8px;
                }
                .textarea:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }
                .actions {
                    margin-top: 12px;
                }
                .button {
                    width: 100%;
                    border: 0;
                    border-radius: 12px;
                    padding: 12px;
                    cursor: pointer;
                    font: 600 14px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                    background: linear-gradient(135deg, #38bdf8, #2563eb);
                    color: #fff;
                }
                .button:disabled {
                    opacity: 0.45;
                    cursor: not-allowed;
                }
            </style>
            <div class="panel" id="panel">
                <div class="top">
                    <div>
                        <div class="title">AI Force Continue</div>
                        <div class="subtitle" id="subtitle"></div>
                    </div>
                    <button class="icon-btn" id="minimizeButton" title="收起">−</button>
                </div>
                <div class="status" id="statusText"></div>
                <label class="label" for="promptTemplate">续写模板</label>
                <select class="select" id="promptTemplate">${optionsHtml}</select>
                <textarea class="textarea" id="promptInput" placeholder="例如：我想知道更多，请你讲得更深入一些。"></textarea>
                <div class="help">
                    只保留手动续写。发送时如果聊天输入框已有内容，插件不会覆盖。
                </div>
                <div class="actions">
                    <button class="button" id="sendPromptButton">立即续写</button>
                </div>
            </div>
            <button class="chip hidden" id="chip">AI Continue</button>
        `;

        state.ui = {
            panel: shadow.getElementById('panel'),
            chip: shadow.getElementById('chip'),
            subtitle: shadow.getElementById('subtitle'),
            statusText: shadow.getElementById('statusText'),
            promptTemplate: shadow.getElementById('promptTemplate'),
            promptInput: shadow.getElementById('promptInput'),
            sendPromptButton: shadow.getElementById('sendPromptButton')
        };

        shadow.getElementById('minimizeButton').addEventListener('click', () => {
            state.ui.panel.classList.add('hidden');
            state.ui.chip.classList.remove('hidden');
        });

        state.ui.chip.addEventListener('click', () => {
            state.ui.panel.classList.remove('hidden');
            state.ui.chip.classList.add('hidden');
        });

        state.ui.sendPromptButton.addEventListener('click', () => {
            sendConfiguredPrompt();
        });

        state.ui.promptTemplate.addEventListener('change', async (event) => {
            config = { ...config, promptTemplate: event.target.value };
            await persistConfig();
            updateFloatingPanel();
        });

        state.ui.promptInput.addEventListener('input', (event) => {
            config = { ...config, customPrompt: event.target.value };
            scheduleConfigSave();
            updateFloatingPanel();
        });
    }

    function updateFloatingPanel() {
        if (!state.ui) {
            return;
        }

        state.ui.subtitle.textContent = `${currentPlatform.name} · 当前页面已接管`;
        state.ui.statusText.textContent = state.statusMessage;
        syncPromptControls();
    }

    function syncPromptControls() {
        if (!state.ui) {
            return;
        }

        const activeElement = state.ui.panel.getRootNode().activeElement;
        const isCustom = config.promptTemplate === 'custom';
        const prompt = isCustom ? (config.customPrompt || '') : getActivePrompt();

        if (state.ui.promptTemplate.value !== config.promptTemplate) {
            state.ui.promptTemplate.value = config.promptTemplate;
        }

        if (activeElement !== state.ui.promptInput) {
            state.ui.promptInput.value = prompt;
        }

        state.ui.promptInput.disabled = !isCustom;
        state.ui.promptInput.placeholder = isCustom
            ? '例如：我想知道更多，请你讲得更深入一些。'
            : '切换到“自定义输入”后可编辑';
        state.ui.sendPromptButton.disabled = !prompt.trim();
    }
})();
