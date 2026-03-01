// background.js

const APP_SWITCH_WARNING_LIMIT = 3;
const APP_SWITCH_AUTO_SUBMIT_COUNT = 4;
const APP_SWITCH_DEBOUNCE_MS = 1500;

function getRestrictionConfig(navigationData) {
  const configuration = navigationData?.configuration || {};
  const warningLimit = Math.max(
    1,
    Number(configuration.appSwitchWarningLimit || APP_SWITCH_WARNING_LIMIT)
  );
  const autoSubmitAt = Math.max(
    warningLimit + 1,
    Number(configuration.appSwitchAutoSubmitCount || APP_SWITCH_AUTO_SUBMIT_COUNT)
  );

  return {
    closeNonTestTabs: configuration.closeNonTestTabs !== false,
    trackApplicationSwitch: configuration.trackApplicationSwitch !== false,
    warningLimit,
    autoSubmitAt
  };
}

function getActiveTestSession() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['testNavigationData'], (result) => {
      resolve(result.testNavigationData || null);
    });
  });
}

function buildAllowedUrlPrefixes(navigationData) {
  const leetcodePrefixes = (navigationData?.leetcodeQuestions || [])
    .map((question) => (question?.url || '').trim())
    .filter(Boolean);

  const testPrefix = navigationData?.testUrl ? [navigationData.testUrl] : [];
  return [...testPrefix, ...leetcodePrefixes];
}

function isAllowedTabUrl(url, navigationData) {
  if (!url) {
    return false;
  }

  const allowedPrefixes = buildAllowedUrlPrefixes(navigationData);
  return allowedPrefixes.some((prefix) => url.startsWith(prefix));
}

function findAllowedTabId(tabs, navigationData) {
  const match = tabs.find((tab) => isAllowedTabUrl(tab.url || '', navigationData));
  return match?.id || null;
}

async function closeTabSafely(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.remove(tabId, () => {
      if (chrome.runtime.lastError) {
        resolve(false);
        return;
      }

      resolve(true);
    });
  });
}

async function ensureAllowedSessionTab(navigationData) {
  const allTabs = await new Promise((resolve) => {
    chrome.tabs.query({}, (tabs) => {
      resolve(tabs || []);
    });
  });

  let allowedTab = allTabs.find((tab) => {
    if (!tab || !tab.id) {
      return false;
    }

    return isAllowedTabUrl(tab.url || '', navigationData);
  });

  if (!allowedTab && navigationData.testUrl) {
    allowedTab = await new Promise((resolve) => {
      chrome.tabs.create({ url: navigationData.testUrl, active: true }, (tab) => {
        resolve(tab || null);
      });
    });
  }

  return allowedTab?.id || null;
}

async function enforceStrictTabLock() {
  const navigationData = await getActiveTestSession();
  if (!navigationData || navigationData.isTestSessionActive !== true) {
    return;
  }

  if (!navigationData.configuration?.restrictTabSwitching) {
    return;
  }

  const restrictionConfig = getRestrictionConfig(navigationData);
  if (!restrictionConfig.closeNonTestTabs) {
    return;
  }

  const sessionTabId = await ensureAllowedSessionTab(navigationData);
  if (!sessionTabId) {
    return;
  }

  const allTabs = await new Promise((resolve) => {
    chrome.tabs.query({}, (tabs) => {
      resolve(tabs || []);
    });
  });

  const disallowedTabs = allTabs.filter((tab) => {
    if (!tab || !tab.id) {
      return false;
    }

    if (tab.id === sessionTabId) {
      return false;
    }

    return !isAllowedTabUrl(tab.url || '', navigationData);
  });

  for (const tab of disallowedTabs) {
    await closeTabSafely(tab.id);
  }

  chrome.tabs.update(sessionTabId, { active: true });

  if (navigationData.activeTabId !== sessionTabId) {
    chrome.storage.local.set({
      testNavigationData: {
        ...navigationData,
        activeTabId: sessionTabId,
        updatedAt: new Date().toISOString()
      }
    });
  }
}

async function sendMessageToSessionTab(navigationData, message) {
  let targetTabId = navigationData?.activeTabId || null;

  if (!targetTabId) {
    const allTabs = await new Promise((resolve) => {
      chrome.tabs.query({}, (tabs) => {
        resolve(tabs || []);
      });
    });

    targetTabId = findAllowedTabId(allTabs, navigationData);
  }

  if (!targetTabId) {
    return false;
  }

  return new Promise((resolve) => {
    chrome.tabs.sendMessage(targetTabId, message, () => {
      if (chrome.runtime.lastError) {
        resolve(false);
        return;
      }

      resolve(true);
    });
  });
}

async function handleApplicationSwitchViolation() {
  const navigationData = await getActiveTestSession();
  if (!navigationData || navigationData.isTestSessionActive !== true) {
    return;
  }

  if (!navigationData.configuration?.restrictTabSwitching) {
    return;
  }

  const restrictionConfig = getRestrictionConfig(navigationData);
  if (!restrictionConfig.trackApplicationSwitch) {
    return;
  }

  const now = Date.now();
  const lastViolationAt = Number(navigationData.lastAppSwitchViolationAt || 0);
  if (lastViolationAt > 0 && now - lastViolationAt < APP_SWITCH_DEBOUNCE_MS) {
    return;
  }

  const violationCount = Number(navigationData.appSwitchViolationCount || 0) + 1;

  const updatedNavigationData = {
    ...navigationData,
    appSwitchViolationCount: violationCount,
    lastAppSwitchViolationAt: now,
    updatedAt: new Date().toISOString()
  };

  chrome.storage.local.set({
    testNavigationData: updatedNavigationData
  });

  if (violationCount <= restrictionConfig.warningLimit) {
    await sendMessageToSessionTab(updatedNavigationData, {
      type: 'applicationSwitchWarning',
      violationCount,
      warningLimit: restrictionConfig.warningLimit,
      autoSubmitAt: restrictionConfig.autoSubmitAt
    });
    return;
  }

  if (violationCount >= restrictionConfig.autoSubmitAt) {
    await sendMessageToSessionTab(updatedNavigationData, {
      type: 'applicationSwitchAutoSubmit',
      violationCount,
      autoSubmitAt: restrictionConfig.autoSubmitAt
    });
  }
}

async function enforceTabRestriction(activeTabId, windowId) {
  const navigationData = await getActiveTestSession();
  if (!navigationData || navigationData.isTestSessionActive !== true) {
    return;
  }

  if (!navigationData.configuration?.restrictTabSwitching) {
    return;
  }

  const activeTab = await new Promise((resolve) => {
    chrome.tabs.get(activeTabId, (tab) => {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }
      resolve(tab || null);
    });
  });

  if (!activeTab) {
    return;
  }

  if (isAllowedTabUrl(activeTab.url || '', navigationData)) {
    if (navigationData.activeTabId !== activeTab.id) {
      chrome.storage.local.set({
        testNavigationData: {
          ...navigationData,
          activeTabId: activeTab.id,
          updatedAt: new Date().toISOString()
        }
      });
    }
    return;
  }

  const tabsInWindow = await new Promise((resolve) => {
    chrome.tabs.query({ windowId }, (tabs) => {
      resolve(tabs || []);
    });
  });

  let targetTabId = null;
  if (navigationData.activeTabId) {
    const activeSessionTab = tabsInWindow.find((tab) => tab.id === navigationData.activeTabId);
    if (activeSessionTab && isAllowedTabUrl(activeSessionTab.url || '', navigationData)) {
      targetTabId = activeSessionTab.id;
    }
  }

  if (!targetTabId) {
    targetTabId = findAllowedTabId(tabsInWindow, navigationData);
  }

  if (targetTabId) {
    chrome.tabs.update(targetTabId, { active: true });
  }
}

chrome.tabs.onActivated.addListener((activeInfo) => {
  enforceStrictTabLock();
  enforceTabRestriction(activeInfo.tabId, activeInfo.windowId);
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    handleApplicationSwitchViolation();
    return;
  }

  enforceStrictTabLock();
});

chrome.tabs.onCreated.addListener(() => {
  enforceStrictTabLock();
});

chrome.tabs.onRemoved.addListener(() => {
  enforceStrictTabLock();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') {
    return;
  }

  enforceStrictTabLock();

  if (!tab || !tab.active) {
    return;
  }

  enforceTabRestriction(tabId, tab.windowId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'closeCurrentTab') {
    if (sender.tab && sender.tab.id) {
      chrome.tabs.remove(sender.tab.id, () => {
        if (chrome.runtime.lastError) {
          console.error('LeetCode Tracker: Failed to close tab:', chrome.runtime.lastError.message);
          sendResponse({ success: false, error: chrome.runtime.lastError.message });
          return;
        }

        sendResponse({ success: true });
      });

      return true;
    }

    sendResponse({ success: false, error: 'No active tab found' });
    return false;
  }

  if (message.type === 'enforceTabRestriction' && sender.tab?.id) {
    enforceStrictTabLock();
    enforceTabRestriction(sender.tab.id, sender.tab.windowId);
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'enforceStrictTabLock') {
    enforceStrictTabLock();
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'submissionData') {
    return;
  }
});