// background.js

importScripts('config.js');

const extensionConfig = globalThis.IAMNEO_EXTENSION_CONFIG || {};
const SERVER_IP = String(extensionConfig.serverIp || '192.168.1.15');
const API_PORT = Number(extensionConfig.apiPort || 4300);
const LEGACY_API_PORTS = new Set((extensionConfig.legacyApiPorts || [3000, 3001]).map((port) => Number(port)));

const APP_SWITCH_WARNING_LIMIT = 3;
const APP_SWITCH_AUTO_SUBMIT_COUNT = 4;
const APP_SWITCH_DEBOUNCE_MS = 1500;
const STRICT_TAB_LOCK_DEBOUNCE_MS = 120;

let strictTabLockDebounceTimer = null;
let isHandlingInterruptedSession = false;
const PENDING_INTERRUPTED_SUBMISSION_KEY = 'pendingInterruptedSubmission';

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

function getAuthToken() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['token'], (result) => {
      resolve(result.token || '');
    });
  });
}

function getStorageValues(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, (result) => {
      resolve(result || {});
    });
  });
}

function setStorageValues(values) {
  return new Promise((resolve) => {
    chrome.storage.local.set(values, () => resolve());
  });
}

function clearTestSessionState() {
  return new Promise((resolve) => {
    chrome.storage.local.remove(['testNavigationData'], () => {
      resolve();
    });
  });
}

function normalizeApiBaseUrl(apiBaseUrl, testUrl) {
  function mapHost(hostName) {
    if (hostName === 'localhost' || hostName === '127.0.0.1') {
      return SERVER_IP;
    }

    return hostName;
  }

  try {
    const parsedTestUrl = new URL(String(testUrl || ''));
    const mappedHost = mapHost(parsedTestUrl.hostname);
    if (mappedHost) {
      return `http://${mappedHost}:${API_PORT}`;
    }
  } catch {
    // Continue with API base URL normalization.
  }

  const rawValue = String(apiBaseUrl || '').trim();
  try {
    const parsedRawValue = new URL(rawValue);
    if (parsedRawValue.hostname === SERVER_IP && LEGACY_API_PORTS.has(Number(parsedRawValue.port))) {
      return `http://${SERVER_IP}:${API_PORT}`;
    }
  } catch {
    // Continue with default normalization path.
  }

  try {
    const parsed = new URL(rawValue);
    return `http://${mapHost(parsed.hostname)}:${API_PORT}`;
  } catch {
    return `http://${SERVER_IP}:${API_PORT}`;
  }
}

async function submitInterruptedTestSession(reason = 'interrupted') {
  if (isHandlingInterruptedSession) {
    return false;
  }

  isHandlingInterruptedSession = true;

  try {
    const storageValues = await getStorageValues(['testNavigationData', PENDING_INTERRUPTED_SUBMISSION_KEY]);
    const navigationData = storageValues.testNavigationData || null;
    const pendingSubmission = storageValues[PENDING_INTERRUPTED_SUBMISSION_KEY] || null;

    const effectiveSession =
      pendingSubmission && pendingSubmission.testId
        ? pendingSubmission
        : navigationData;

    if (!effectiveSession || !effectiveSession.testId) {
      return false;
    }

    const token = await getAuthToken();
    const headers = {
      'Content-Type': 'application/json'
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const submissionPayload = {
      answers: {
        mcqAnswers: effectiveSession.mcqAnswers || {},
        latestLeetcodeSubmission: effectiveSession.latestLeetcodeSubmissionResponse || null
      },
      submittedBy: {
        email: effectiveSession.userEmail || null
      },
      startedAt: effectiveSession.startedAt || null,
      submittedAt: new Date().toISOString(),
      metadata: {
        autoSubmitted: true,
        reason
      }
    };

    await setStorageValues({
      [PENDING_INTERRUPTED_SUBMISSION_KEY]: {
        ...effectiveSession,
        ...submissionPayload,
        updatedAt: new Date().toISOString()
      }
    });

    let shouldClearPendingSubmission = false;

    try {
      const apiBaseUrl = normalizeApiBaseUrl(effectiveSession.apiBaseUrl, effectiveSession.testUrl);
      const response = await fetch(`${apiBaseUrl}/api/tests/${effectiveSession.testId}/submit`, {
        method: 'POST',
        headers,
        body: JSON.stringify(submissionPayload)
      });

      let responseData = null;
      try {
        responseData = await response.json();
      } catch {
        responseData = null;
      }

      if (response.ok && responseData?.success) {
        shouldClearPendingSubmission = true;
      } else {
        const backendErrorMessage = String(responseData?.error || '').trim();
        const hasReachedAttemptLimit =
          response.status === 400 && /maximum\s+attempt\s+limit\s+reached/i.test(backendErrorMessage);

        if (hasReachedAttemptLimit) {
          shouldClearPendingSubmission = true;
        }
      }
    } catch (error) {
      console.error('LeetCode Tracker: Failed to auto-submit interrupted test session:', error);
    }

    if (shouldClearPendingSubmission) {
      await clearTestSessionState();
      await new Promise((resolve) => {
        chrome.storage.local.remove([PENDING_INTERRUPTED_SUBMISSION_KEY], () => resolve());
      });
      return true;
    }

    if (navigationData && navigationData.isTestSessionActive === true) {
      await setStorageValues({
        testNavigationData: {
          ...navigationData,
          isTestSessionActive: false,
          interruptedAt: new Date().toISOString(),
          interruptionReason: reason
        }
      });
    }

    return false;
  } finally {
    isHandlingInterruptedSession = false;
  }
}

function buildAllowedUrlPrefixes(navigationData) {
  const leetcodeAuthPrefixes = [
    'https://leetcode.com/accounts/login',
    'https://leetcode.com/accounts/signup',
    'https://leetcode.com/accounts/password/reset'
  ];

  const leetcodePrefixes = (navigationData?.leetcodeQuestions || [])
    .map((question) => (question?.url || '').trim())
    .filter(Boolean);

  const testPrefix = navigationData?.testUrl ? [navigationData.testUrl] : [];
  return [...testPrefix, ...leetcodePrefixes, ...leetcodeAuthPrefixes];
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

function scheduleStrictTabLock() {
  if (strictTabLockDebounceTimer) {
    clearTimeout(strictTabLockDebounceTimer);
  }

  strictTabLockDebounceTimer = setTimeout(() => {
    strictTabLockDebounceTimer = null;
    enforceStrictTabLock();
  }, STRICT_TAB_LOCK_DEBOUNCE_MS);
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
  scheduleStrictTabLock();
  enforceTabRestriction(activeInfo.tabId, activeInfo.windowId);
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    handleApplicationSwitchViolation();
    return;
  }

  scheduleStrictTabLock();
});

chrome.tabs.onCreated.addListener(() => {
  scheduleStrictTabLock();
});

chrome.tabs.onRemoved.addListener(() => {
  chrome.windows.getAll({}, async (windows) => {
    if ((windows || []).length === 0) {
      await submitInterruptedTestSession('all_windows_closed');
      return;
    }

    scheduleStrictTabLock();
  });
});

chrome.windows.onRemoved.addListener(() => {
  chrome.windows.getAll({}, async (windows) => {
    if ((windows || []).length === 0) {
      await submitInterruptedTestSession('all_windows_closed');
    }
  });
});

chrome.runtime.onStartup.addListener(() => {
  submitInterruptedTestSession('browser_restarted');
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') {
    return;
  }

  scheduleStrictTabLock();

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
    scheduleStrictTabLock();
    enforceTabRestriction(sender.tab.id, sender.tab.windowId);
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'enforceStrictTabLock') {
    scheduleStrictTabLock();
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'submissionData') {
    return;
  }
});