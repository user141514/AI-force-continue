// AI Force Continue - Background Script

const DEFAULT_CONFIG = {
    promptTemplate: 'continue',
    customPrompt: ''
};

chrome.runtime.onInstalled.addListener(() => {
    chrome.storage.sync.get(['forceContinueConfig'], (result) => {
        if (!result.forceContinueConfig) {
            chrome.storage.sync.set({
                forceContinueConfig: DEFAULT_CONFIG
            });
        }
    });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete' || !tab.url) {
        return;
    }

    const supportedHosts = [
        'chat.openai.com',
        'chatgpt.com',
        'claude.ai',
        'kimi.moonshot.cn',
        'tongyi.aliyun.com',
        'yiyan.baidu.com',
        'chat.deepseek.com'
    ];

    const isSupported = supportedHosts.some((host) => tab.url.includes(host));
    if (!isSupported) {
        return;
    }

    chrome.action.setIcon({
        tabId,
        path: {
            16: 'icon16.png',
            48: 'icon48.png',
            128: 'icon128.png'
        }
    }).catch(() => {});

    chrome.action.setBadgeText({
        tabId,
        text: ''
    }).catch(() => {});
});
