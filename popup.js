// AI Force Continue - Popup Script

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

let promptSaveTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
    const promptTemplateSelect = document.getElementById('promptTemplate');
    const customPromptInput = document.getElementById('customPrompt');
    const promptPreview = document.getElementById('promptPreview');
    const platformNameSpan = document.getElementById('platformName');
    const statusMessageBox = document.getElementById('statusMessage');

    populateTemplateOptions(promptTemplateSelect);

    function populateTemplateOptions(select) {
        select.innerHTML = PROMPT_TEMPLATES.map((template) => (
            `<option value="${template.id}">${template.label}</option>`
        )).join('');
    }

    function getTemplatePrompt(templateId) {
        const matched = PROMPT_TEMPLATES.find((template) => template.id === templateId);
        return matched ? matched.prompt : PROMPT_TEMPLATES[0].prompt;
    }

    function applyPromptEditorState(config) {
        const isCustom = config.promptTemplate === 'custom';
        customPromptInput.disabled = !isCustom;
        customPromptInput.placeholder = isCustom
            ? '例如：我想知道更多，请你讲得更深入一些。'
            : '选择“自定义输入”后可编辑';

        promptPreview.textContent = isCustom
            ? (config.customPrompt || '请先输入自定义续写提示。')
            : getTemplatePrompt(config.promptTemplate);
    }

    async function loadConfig() {
        return new Promise((resolve) => {
            chrome.storage.sync.get(['forceContinueConfig'], (result) => {
                const config = {
                    ...DEFAULT_CONFIG,
                    ...(result.forceContinueConfig || {})
                };

                promptTemplateSelect.value = config.promptTemplate || 'continue';
                customPromptInput.value = config.customPrompt || '';
                applyPromptEditorState(config);
                resolve(config);
            });
        });
    }

    function buildConfig() {
        return {
            promptTemplate: promptTemplateSelect.value || 'continue',
            customPrompt: customPromptInput.value.trim()
        };
    }

    async function saveConfig() {
        const config = buildConfig();
        return new Promise((resolve) => {
            chrome.storage.sync.set({ forceContinueConfig: config }, () => {
                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (!tabs[0]) {
                        resolve(config);
                        return;
                    }

                    chrome.tabs.sendMessage(
                        tabs[0].id,
                        {
                            type: 'CONFIG_UPDATE',
                            config
                        },
                        () => resolve(config)
                    );
                });
            });
        });
    }

    function debouncedSave() {
        window.clearTimeout(promptSaveTimer);
        promptSaveTimer = window.setTimeout(() => {
            saveConfig();
        }, 250);
    }

    async function updateStatus() {
        return new Promise((resolve) => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (!tabs[0]) {
                    platformNameSpan.textContent = '未检测到';
                    statusMessageBox.textContent = '当前标签页不是支持的聊天页面。';
                    resolve();
                    return;
                }

                chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_STATUS' }, (response) => {
                    if (chrome.runtime.lastError || !response) {
                        platformNameSpan.textContent = '未检测到';
                        statusMessageBox.textContent = '当前标签页不是支持的聊天页面，或页面尚未刷新。';
                    } else {
                        platformNameSpan.textContent = response.platform || '未知';
                        statusMessageBox.textContent = response.statusMessage || '准备就绪';
                    }
                    resolve();
                });
            });
        });
    }

    promptTemplateSelect.addEventListener('change', async () => {
        const config = await saveConfig();
        applyPromptEditorState(config);
    });

    customPromptInput.addEventListener('input', () => {
        const config = buildConfig();
        applyPromptEditorState(config);
        debouncedSave();
    });

    await loadConfig();
    await updateStatus();
});
