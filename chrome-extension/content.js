// content.js - Content script for extracting LeetCode submission data

const extensionConfig = globalThis.IAMNEO_EXTENSION_CONFIG || {};
const SERVER_IP = String(extensionConfig.serverIp || '192.168.1.15');
const API_PORT = Number(extensionConfig.apiPort || 4300);
const LEGACY_API_PORTS = new Set((extensionConfig.legacyApiPorts || [3000, 3001]).map((port) => Number(port)));

function normalizeLeetcodeUrls(questions) {
  return (questions || [])
    .map((question) => (question && question.url ? question.url.trim() : ''))
    .filter(Boolean);
}

function buildMcqQuestionUrl(testUrl, questionIndex) {
  try {
    const url = new URL(testUrl);
    url.searchParams.set('q', String(questionIndex + 1));
    return url.toString();
  } catch {
    const separator = testUrl.includes('?') ? '&' : '?';
    return `${testUrl}${separator}q=${questionIndex + 1}`;
  }
}

function readMcqQuestionIndexFromCurrentUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const value = Number(params.get('q'));
    if (Number.isNaN(value) || value <= 0) {
      return 0;
    }

    return value - 1;
  } catch {
    return 0;
  }
}

function setNavigationData(update) {
  chrome.storage.local.get(['testNavigationData'], (result) => {
    const current = result.testNavigationData || {};
    const merged = {
      ...current,
      ...update,
      updatedAt: new Date().toISOString()
    };

    chrome.storage.local.set({ testNavigationData: merged });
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

let isMcqPersistenceListenerAttached = false;

function getCurrentMcqInputName(questionIndex) {
  return `public-mcq-${questionIndex}`;
}

function readSelectedMcqOptionIndexes(questionIndex) {
  const inputName = getCurrentMcqInputName(questionIndex);
  const inputs = Array.from(document.querySelectorAll(`input[name="${inputName}"]`));

  if (inputs.length === 0) {
    return null;
  }

  const selectedIndexes = [];
  inputs.forEach((input, optionIndex) => {
    if (input.checked) {
      selectedIndexes.push(optionIndex);
    }
  });

  return selectedIndexes;
}

function persistCurrentMcqAnswerSelection() {
  const questionIndex = readMcqQuestionIndexFromCurrentUrl();
  const selectedOptionIndexes = readSelectedMcqOptionIndexes(questionIndex);

  if (!Array.isArray(selectedOptionIndexes)) {
    return;
  }

  chrome.storage.local.get(['testNavigationData'], (result) => {
    const navigationData = result.testNavigationData;
    if (!navigationData || !navigationData.testUrl) {
      return;
    }

    const mcqAnswers = {
      ...(navigationData.mcqAnswers || {}),
      [questionIndex]: selectedOptionIndexes
    };

    chrome.storage.local.set({
      testNavigationData: {
        ...navigationData,
        mcqAnswers,
        updatedAt: new Date().toISOString()
      }
    });
  });
}

function applyStoredMcqAnswerSelection(questionIndex, selectedOptionIndexes) {
  if (!Array.isArray(selectedOptionIndexes)) {
    return false;
  }

  const selectedIndexesSet = new Set(selectedOptionIndexes);

  const inputName = getCurrentMcqInputName(questionIndex);
  const inputs = Array.from(document.querySelectorAll(`input[name="${inputName}"]`));

  if (inputs.length === 0) {
    return false;
  }

  inputs.forEach((input, optionIndex) => {
    const shouldSelect = selectedIndexesSet.has(optionIndex);
    if (Boolean(input.checked) !== shouldSelect) {
      input.click();
    }
  });

  return true;
}

function restoreCurrentMcqAnswerSelection(maxAttempts = 25, attempt = 0) {
  const questionIndex = readMcqQuestionIndexFromCurrentUrl();

  chrome.storage.local.get(['testNavigationData'], (result) => {
    const navigationData = result.testNavigationData;
    const storedAnswers = navigationData?.mcqAnswers || {};
    const selectedOptionIndexes = storedAnswers[questionIndex];

    if (!Array.isArray(selectedOptionIndexes) || selectedOptionIndexes.length === 0) {
      return;
    }

    const applied = applyStoredMcqAnswerSelection(questionIndex, selectedOptionIndexes);
    if (!applied && attempt < maxAttempts) {
      setTimeout(() => restoreCurrentMcqAnswerSelection(maxAttempts, attempt + 1), 120);
    }
  });
}

function initMcqAnswerPersistence() {
  if (!isMcqPersistenceListenerAttached) {
    document.addEventListener('change', (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) {
        return;
      }

      if (!target.name || !target.name.startsWith('public-mcq-')) {
        return;
      }

      persistCurrentMcqAnswerSelection();
    });

    isMcqPersistenceListenerAttached = true;
  }

  restoreCurrentMcqAnswerSelection();
}

function persistLeetcodeSubmissionResponse(submissionData) {
  chrome.storage.local.get(['testNavigationData'], (result) => {
    const navigationData = result.testNavigationData;
    if (!navigationData || !navigationData.testUrl) {
      return;
    }

    const leetcodeUrls = normalizeLeetcodeUrls(navigationData.leetcodeQuestions);
    const currentLeetcodeIndex = leetcodeUrls.findIndex((url) => window.location.href.startsWith(url));
    const safeLeetcodeIndex = currentLeetcodeIndex >= 0
      ? currentLeetcodeIndex
      : Number(navigationData.currentLeetcodeIndex || -1);
    const questionUrl = safeLeetcodeIndex >= 0
      ? (leetcodeUrls[safeLeetcodeIndex] || window.location.href)
      : window.location.href;

    const responseEntry = {
      ...submissionData,
      questionIndex: safeLeetcodeIndex,
      questionUrl,
      capturedAt: new Date().toISOString()
    };

    chrome.storage.local.set({
      testNavigationData: {
        ...navigationData,
        latestLeetcodeSubmissionResponse: responseEntry,
        leetcodeSubmissionResponses: {
          ...(navigationData.leetcodeSubmissionResponses || {}),
          [questionUrl]: responseEntry
        },
        updatedAt: new Date().toISOString()
      }
    });
  });
}

let testNavigationTimerInterval = null;
let isEndingTestSession = false;
let isSecurityConfigApplied = false;
let clipboardRestrictionAttached = false;
let tabSwitchRestrictionAttached = false;
let fullScreenRestrictionAttached = false;
let fullScreenGestureHandlersAttached = false;

const fullScreenOverlayId = 'test-fullscreen-required-overlay';

const clipboardBlockHandler = (event) => {
  event.preventDefault();
  event.stopPropagation();
};

const keyboardBlockHandler = (event) => {
  const isModifierPressed = event.ctrlKey || event.metaKey;
  if (!isModifierPressed) {
    return;
  }

  const key = String(event.key || '').toLowerCase();
  if (['c', 'v', 'x', 'a'].includes(key)) {
    event.preventDefault();
    event.stopPropagation();
  }
};

const tabSwitchHandler = () => {
  if (document.hidden || document.visibilityState === 'hidden') {
    chrome.runtime.sendMessage({ type: 'enforceTabRestriction' }, () => {
      // Ignore runtime errors for tabs where extension context may be unavailable.
    });
  }
};

const fullScreenChangeHandler = () => {
  if (document.fullscreenElement) {
    removeFullScreenOverlay();
    return;
  }

  ensureFullScreenOverlay();
};

async function requestFullScreenFromUserGesture() {
  if (document.fullscreenElement) {
    removeFullScreenOverlay();
    return;
  }

  try {
    await document.documentElement.requestFullscreen();
    removeFullScreenOverlay();
  } catch {
    ensureFullScreenOverlay();
  }
}

function ensureFullScreenOverlay() {
  if (document.getElementById(fullScreenOverlayId)) {
    return;
  }

  const overlay = document.createElement('div');
  overlay.id = fullScreenOverlayId;
  overlay.style.position = 'fixed';
  overlay.style.top = '0';
  overlay.style.left = '0';
  overlay.style.width = '100%';
  overlay.style.height = '100%';
  overlay.style.background = 'rgba(0, 0, 0, 0.88)';
  overlay.style.zIndex = '2147483647';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.flexDirection = 'column';
  overlay.style.gap = '12px';
  overlay.style.color = '#ffffff';
  overlay.style.fontFamily = 'Arial, sans-serif';
  overlay.style.padding = '24px';
  overlay.style.textAlign = 'center';

  const title = document.createElement('h2');
  title.textContent = 'Full screen is required for this test';
  title.style.margin = '0';

  const description = document.createElement('p');
  description.textContent = 'Click the button below to continue the test in full screen mode.';
  description.style.margin = '0';

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Enter Full Screen';
  button.style.padding = '10px 16px';
  button.style.cursor = 'pointer';
  button.addEventListener('click', async () => {
    await requestFullScreenFromUserGesture();
  });

  overlay.appendChild(title);
  overlay.appendChild(description);
  overlay.appendChild(button);
  document.body.appendChild(overlay);
}

function removeFullScreenOverlay() {
  const overlay = document.getElementById(fullScreenOverlayId);
  if (overlay) {
    overlay.remove();
  }
}

const fullScreenGestureHandler = (event) => {
  if (document.fullscreenElement) {
    return;
  }

  if (event.type === 'keydown') {
    const allowedKeys = ['Enter', ' ', 'Spacebar'];
    if (!allowedKeys.includes(event.key)) {
      return;
    }
  }

  event.preventDefault();
  event.stopPropagation();
  requestFullScreenFromUserGesture();
};

function attachFullScreenGestureHandlers() {
  if (fullScreenGestureHandlersAttached) {
    return;
  }

  document.addEventListener('pointerdown', fullScreenGestureHandler, true);
  document.addEventListener('keydown', fullScreenGestureHandler, true);
  fullScreenGestureHandlersAttached = true;
}

function detachFullScreenGestureHandlers() {
  if (!fullScreenGestureHandlersAttached) {
    return;
  }

  document.removeEventListener('pointerdown', fullScreenGestureHandler, true);
  document.removeEventListener('keydown', fullScreenGestureHandler, true);
  fullScreenGestureHandlersAttached = false;
}

function applyTestSecurityConfiguration(configuration) {
  if (isSecurityConfigApplied) {
    return;
  }

  const shouldRestrictTabSwitching = Boolean(configuration?.restrictTabSwitching);
  const shouldPreventCopyPaste = Boolean(configuration?.preventCopyPaste);
  const shouldRequireFullScreen = Boolean(configuration?.requireFullScreen);

  if (shouldPreventCopyPaste && !clipboardRestrictionAttached) {
    document.addEventListener('copy', clipboardBlockHandler, true);
    document.addEventListener('cut', clipboardBlockHandler, true);
    document.addEventListener('paste', clipboardBlockHandler, true);
    document.addEventListener('contextmenu', clipboardBlockHandler, true);
    document.addEventListener('keydown', keyboardBlockHandler, true);
    clipboardRestrictionAttached = true;
  }

  if (shouldRestrictTabSwitching && !tabSwitchRestrictionAttached) {
    document.addEventListener('visibilitychange', tabSwitchHandler);
    tabSwitchRestrictionAttached = true;
  }

  if (shouldRequireFullScreen && !fullScreenRestrictionAttached) {
    document.addEventListener('fullscreenchange', fullScreenChangeHandler);
    ensureFullScreenOverlay();
    attachFullScreenGestureHandlers();
    fullScreenRestrictionAttached = true;
  }

  isSecurityConfigApplied = true;
}

function cleanupTestSecurityConfiguration() {
  if (clipboardRestrictionAttached) {
    document.removeEventListener('copy', clipboardBlockHandler, true);
    document.removeEventListener('cut', clipboardBlockHandler, true);
    document.removeEventListener('paste', clipboardBlockHandler, true);
    document.removeEventListener('contextmenu', clipboardBlockHandler, true);
    document.removeEventListener('keydown', keyboardBlockHandler, true);
    clipboardRestrictionAttached = false;
  }

  if (tabSwitchRestrictionAttached) {
    document.removeEventListener('visibilitychange', tabSwitchHandler);
    tabSwitchRestrictionAttached = false;
  }

  if (fullScreenRestrictionAttached) {
    document.removeEventListener('fullscreenchange', fullScreenChangeHandler);
    fullScreenRestrictionAttached = false;
  }

  detachFullScreenGestureHandlers();

  removeFullScreenOverlay();
  isSecurityConfigApplied = false;
}

function clearTopNavigationOffset() {
  const body = document.body;
  if (!body) {
    return;
  }

  if (body.dataset.testNavOriginalMarginTop !== undefined) {
    body.style.marginTop = body.dataset.testNavOriginalMarginTop;
    delete body.dataset.testNavOriginalMarginTop;
  }
}

function applyTopNavigationOffset(heightInPixels) {
  const body = document.body;
  if (!body) {
    return;
  }

  if (body.dataset.testNavOriginalMarginTop === undefined) {
    body.dataset.testNavOriginalMarginTop = window.getComputedStyle(body).marginTop || '0px';
  }

  const originalMargin = Number.parseFloat(body.dataset.testNavOriginalMarginTop || '0') || 0;
  body.style.marginTop = `${originalMargin + heightInPixels}px`;
}

function formatRemainingTime(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function endTestSession() {
  if (testNavigationTimerInterval) {
    clearInterval(testNavigationTimerInterval);
    testNavigationTimerInterval = null;
  }

  cleanupTestSecurityConfiguration();

  chrome.storage.local.remove(['testNavigationData']);

  const existingOverlay = document.getElementById('test-navigation-overlay');
  if (existingOverlay) {
    existingOverlay.remove();
  }

  clearTopNavigationOffset();

  chrome.runtime.sendMessage({ type: 'closeCurrentTab' }, () => {
    if (chrome.runtime.lastError) {
      console.error('LeetCode Tracker: Unable to close tab:', chrome.runtime.lastError.message);
    }
  });
}

function submitAndEndTestSession() {
  if (isEndingTestSession) {
    return;
  }

  isEndingTestSession = true;
  submitTest()
    .then(({ success, message }) => {
      if (success) {
        endTestSession();
        return;
      }

      isEndingTestSession = false;
      alert(message || 'Failed to submit test answers. Please try ending the test again.');
    })
    .catch((error) => {
      console.error('LeetCode Tracker: Error while ending test session:', error);
      isEndingTestSession = false;
      alert('Failed to submit test answers. Please try again.');
    });
}

function confirmManualEndAction() {
  const confirmationText = window.prompt('Type "end" to finish and submit your test.');
  if (confirmationText === null) {
    return false;
  }

  return confirmationText.trim().toLowerCase() === 'end';
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') {
    return;
  }

  if (message.type === 'applicationSwitchWarning') {
    const violationCount = Number(message.violationCount || 0);
    const warningLimit = Number(message.warningLimit || 3);
    const autoSubmitAt = Number(message.autoSubmitAt || 4);
    alert(
      `Warning ${violationCount}/${warningLimit}: Do not switch to other applications during the test. ` +
      `On violation ${autoSubmitAt}, your test will be submitted automatically.`
    );
    sendResponse?.({ success: true });
    return;
  }

  if (message.type === 'applicationSwitchAutoSubmit') {
    const violationCount = Number(message.violationCount || 4);
    alert(
      `Application switch violation ${violationCount}. Test is being submitted automatically.`
    );
    submitAndEndTestSession();
    sendResponse?.({ success: true });
  }
});

function createNavigationOverlay(navigationData) {
  const existingOverlay = document.getElementById('test-navigation-overlay');
  if (existingOverlay) {
    existingOverlay.remove();
  }

  clearTopNavigationOffset();

  if (testNavigationTimerInterval) {
    clearInterval(testNavigationTimerInterval);
    testNavigationTimerInterval = null;
  }

  const leetcodeUrls = normalizeLeetcodeUrls(navigationData.leetcodeQuestions);
  const mcqQuestions = navigationData.mcqQuestions || [];
  const currentMcqIndex = Math.max(0, Number(navigationData.currentMcqIndex || 0));
  const currentLeetcodeIndex = Number(navigationData.currentLeetcodeIndex || -1);
  const phase = navigationData.phase || 'mcq';
  const userEmail = navigationData.userEmail || 'Unknown user';

  let questionText = '';
  if (phase === 'mcq') {
    questionText = `Question ${Math.min(currentMcqIndex + 1, Math.max(mcqQuestions.length, 1))}/${Math.max(mcqQuestions.length, 1)}`;
  } else {
    const safeLeetIndex = currentLeetcodeIndex >= 0 ? currentLeetcodeIndex : 0;
    questionText = `Question ${Math.min(safeLeetIndex + 1, Math.max(leetcodeUrls.length, 1))}/${Math.max(leetcodeUrls.length, 1)}`;
  }

  const overlay = document.createElement('div');
  overlay.id = 'test-navigation-overlay';
  overlay.style.position = 'fixed';
  overlay.style.top = '0';
  overlay.style.left = '0';
  overlay.style.right = '0';
  overlay.style.width = '100%';
  overlay.style.background = 'linear-gradient(135deg, #4f46e5 0%, #4338ca 100%)';
  overlay.style.color = '#ffffff';
  overlay.style.padding = '12px 20px';
  overlay.style.boxSizing = 'border-box';
  overlay.style.boxShadow = '0 4px 12px rgba(79, 70, 229, 0.3)';
  overlay.style.zIndex = '2147483647';
  overlay.style.fontFamily = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
  overlay.style.fontSize = '14px';

  overlay.innerHTML = `
    <style>
      #test-navigation-overlay button {
        padding: 8px 16px;
        font-size: 13px;
        font-weight: 500;
        font-family: inherit;
        border: none;
        border-radius: 6px;
        cursor: pointer;
        transition: all 0.15s ease;
        background: rgba(255, 255, 255, 0.15);
        color: white;
        backdrop-filter: blur(4px);
      }
      #test-navigation-overlay button:hover {
        background: rgba(255, 255, 255, 0.25);
        transform: translateY(-1px);
      }
      #test-navigation-overlay button:active {
        transform: translateY(0);
      }
      #test-nav-end {
        background: rgba(239, 68, 68, 0.9) !important;
      }
      #test-nav-end:hover {
        background: rgba(220, 38, 38, 1) !important;
      }
    </style>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:44px;">
      <div style="display:flex;flex-direction:column;justify-content:center;min-width:200px;max-width:32%;">
        <div style="font-size:12px;opacity:0.85;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${userEmail}</div>
        <div style="font-size:15px;font-weight:600;color:#ffffff;">${questionText}</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:center;gap:10px;flex:1;">
        <button id="test-nav-prev">← Previous</button>
        <button id="test-nav-open">Open Question</button>
        <button id="test-nav-next">Next →</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:12px;min-width:180px;max-width:28%;">
        <div style="display:flex;flex-direction:column;align-items:flex-end;">
          <span style="font-size:11px;opacity:0.8;">Time Remaining</span>
          <span id="test-nav-timer" style="font-size:18px;font-weight:700;color:#fef3c7;">--:--</span>
        </div>
        <button id="test-nav-end">End Test</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  applyTopNavigationOffset(overlay.offsetHeight + 6);

  const timerElement = document.getElementById('test-nav-timer');

  const durationMinutes = Number(navigationData.durationMinutes || 0);
  let startedAtMs = navigationData.startedAt ? new Date(navigationData.startedAt).getTime() : Date.now();
  if (Number.isNaN(startedAtMs)) {
    startedAtMs = Date.now();
    setNavigationData({ startedAt: new Date(startedAtMs).toISOString() });
  }

  if (durationMinutes > 0 && timerElement) {
    const endAtMs = startedAtMs + durationMinutes * 60 * 1000;
    const updateTimer = () => {
      const remaining = endAtMs - Date.now();
      if (remaining <= 0) {
        timerElement.textContent = '00:00';
        submitAndEndTestSession();
        return;
      }

      timerElement.textContent = formatRemainingTime(remaining);
    };

    updateTimer();
    testNavigationTimerInterval = setInterval(updateTimer, 1000);
  }

  const prevButton = document.getElementById('test-nav-prev');
  const nextButton = document.getElementById('test-nav-next');
  const openButton = document.getElementById('test-nav-open');
  const endButton = document.getElementById('test-nav-end');

  prevButton?.addEventListener('click', () => {
    if (phase === 'mcq') {
      const previousIndex = Math.max(0, currentMcqIndex - 1);
      setNavigationData({
        phase: 'mcq',
        currentMcqIndex: previousIndex
      });
      window.location.href = buildMcqQuestionUrl(navigationData.testUrl, previousIndex);
      return;
    }

    if (phase === 'leetcode') {
      if (currentLeetcodeIndex <= 0) {
        setNavigationData({ phase: 'mcq', currentLeetcodeIndex: -1 });
        window.location.href = navigationData.testUrl;
        return;
      }

      const previousIndex = currentLeetcodeIndex - 1;
      setNavigationData({ phase: 'leetcode', currentLeetcodeIndex: previousIndex });
      window.location.href = leetcodeUrls[previousIndex];
    }
  });

  nextButton?.addEventListener('click', () => {
    if (phase === 'mcq') {
      if (currentMcqIndex < mcqQuestions.length - 1) {
        const nextMcqIndex = currentMcqIndex + 1;
        setNavigationData({ phase: 'mcq', currentMcqIndex: nextMcqIndex });
        window.location.href = buildMcqQuestionUrl(navigationData.testUrl, nextMcqIndex);
        return;
      }

      if (leetcodeUrls.length > 0) {
        setNavigationData({ phase: 'leetcode', currentLeetcodeIndex: 0 });
        window.location.href = leetcodeUrls[0];
      }
      return;
    }

    if (phase === 'leetcode') {
      const nextIndex = currentLeetcodeIndex + 1;
      if (nextIndex < leetcodeUrls.length) {
        setNavigationData({ phase: 'leetcode', currentLeetcodeIndex: nextIndex });
        window.location.href = leetcodeUrls[nextIndex];
      }
    }
  });

  openButton?.addEventListener('click', () => {
    if (phase === 'mcq') {
      window.location.href = buildMcqQuestionUrl(navigationData.testUrl, currentMcqIndex);
      return;
    }

    if (phase === 'leetcode') {
      const targetUrl = leetcodeUrls[currentLeetcodeIndex] || leetcodeUrls[0];
      if (targetUrl) {
        window.location.href = targetUrl;
      }
    }
  });

  endButton?.addEventListener('click', () => {
    if (!confirmManualEndAction()) {
      alert('Test was not ended. Please type "end" to submit and finish.');
      return;
    }

    submitAndEndTestSession();
  });
}

function initTestNavigationOverlay() {
  chrome.storage.local.get(['testNavigationData'], (result) => {
    const navigationData = result.testNavigationData;
    if (!navigationData || !navigationData.testUrl || navigationData.isTestSessionActive !== true) {
      cleanupTestSecurityConfiguration();
      return;
    }

    const onTestPage = window.location.href.startsWith(navigationData.testUrl);
    const leetcodeUrls = normalizeLeetcodeUrls(navigationData.leetcodeQuestions);
    const onLeetcodeTarget = leetcodeUrls.some((url) => window.location.href.startsWith(url));

    if (!onTestPage && !onLeetcodeTarget) {
      cleanupTestSecurityConfiguration();
      return;
    }

    applyTestSecurityConfiguration(navigationData.configuration || {});

    if (onTestPage && navigationData.phase !== 'mcq') {
      setNavigationData({ phase: 'mcq', currentLeetcodeIndex: -1 });
      createNavigationOverlay({ ...navigationData, phase: 'mcq', currentLeetcodeIndex: -1 });
      return;
    }

    if (onTestPage) {
      const currentMcqIndex = readMcqQuestionIndexFromCurrentUrl();
      setNavigationData({ phase: 'mcq', currentMcqIndex, currentLeetcodeIndex: -1 });
      createNavigationOverlay({ ...navigationData, phase: 'mcq', currentMcqIndex, currentLeetcodeIndex: -1 });
      initMcqAnswerPersistence();
      return;
    }

    if (onLeetcodeTarget) {
      const currentLeetcodeIndex = leetcodeUrls.findIndex((url) => window.location.href.startsWith(url));
      const safeIndex = currentLeetcodeIndex >= 0 ? currentLeetcodeIndex : 0;
      setNavigationData({ phase: 'leetcode', currentLeetcodeIndex: safeIndex });
      createNavigationOverlay({ ...navigationData, phase: 'leetcode', currentLeetcodeIndex: safeIndex });
      return;
    }

    createNavigationOverlay(navigationData);
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTestNavigationOverlay);
} else {
  initTestNavigationOverlay();
}

// Submit test function
function submitTest() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['testNavigationData', 'token'], (result) => {
      const navigationData = result.testNavigationData;
      const token = result.token;

      if (!navigationData || !navigationData.testId) {
        console.warn('LeetCode Tracker: Missing testNavigationData/testId. Treating as already-ended session.');
        resolve({ success: true, message: null });
        return;
      }

      const answers = {
        mcqAnswers: navigationData.mcqAnswers || {},
        latestLeetcodeSubmission: navigationData.latestLeetcodeSubmissionResponse || null
      };

      const headers = {
        'Content-Type': 'application/json'
      };

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const apiBaseUrl = normalizeApiBaseUrl(navigationData.apiBaseUrl, navigationData.testUrl);

      fetch(`${apiBaseUrl}/api/tests/${navigationData.testId}/submit`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          answers,
          submittedBy: {
            email: navigationData.userEmail || null
          },
          startedAt: navigationData.startedAt || null,
          submittedAt: new Date().toISOString()
        })
      })
        .then(async (response) => {
          let data = null;

          try {
            data = await response.json();
          } catch {
            data = null;
          }

          return {
            ok: response.ok,
            status: response.status,
            data
          };
        })
        .then(({ ok, status, data }) => {
          if (ok && data?.success) {
            resolve({ success: true, message: null });
            return;
          }

          const backendErrorMessage = String(data?.error || '').trim();
          const hasReachedAttemptLimit =
            status === 400 && /maximum\s+attempt\s+limit\s+reached/i.test(backendErrorMessage);

          if (hasReachedAttemptLimit) {
            console.warn('LeetCode Tracker: Attempt limit reached while ending test; treating as already submitted.');
            resolve({ success: true, message: null });
            return;
          }

          console.error('LeetCode Tracker: Test submission failed:', { status, data });
          resolve({
            success: false,
            message: backendErrorMessage || 'Failed to submit test answers. Please try ending the test again.'
          });
        })
        .catch((error) => {
          console.error('LeetCode Tracker: Error submitting test:', error);
          resolve({
            success: false,
            message: 'Unable to connect to server. Please ensure backend is running and try again.'
          });
        });
    });
  });
}

function parsePassedTestCasesFromText(rawText) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return null;
  }

  const patterns = [
    /(\d+)\s*\/\s*(\d+)\s*(?:test\s*cases?|testcases?|tests?)\s*(?:passed|pass)?/i,
    /(?:test\s*cases?|testcases?|tests?)\s*(?:passed|pass)?\s*[:\-]?\s*(\d+)\s*\/\s*(\d+)/i,
    /(?:passed|pass)\s*[:\-]?\s*(\d+)\s*\/\s*(\d+)\s*(?:test\s*cases?|testcases?|tests?)?/i,
    /(\d+)\s*(?:out\s*of|of)\s*(\d+)\s*(?:test\s*cases?|testcases?|tests?)/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) {
      continue;
    }

    const passed = Number.parseInt(match[1], 10);
    const total = Number.parseInt(match[2], 10);

    if (!Number.isFinite(passed) || !Number.isFinite(total)) {
      continue;
    }

    if (passed < 0) {
      continue;
    }

    return passed;
  }

  return null;
}

function extractPassedTestCasesFromSubmissionPage() {
  const selectorCandidates = [
    '[data-e2e="submission-result"]',
    '[data-cy="submission-result"]',
    '[data-cy="result"]',
    '[data-e2e*="result"]',
    '[data-cy*="result"]',
    '[data-e2e*="test"]',
    '[data-cy*="test"]',
    '[class*="result"]',
    '[id*="result"]',
    '.submission-result',
    '.result-container',
    '.result-panel',
    '.ant-card-body'
  ];

  const testKeywordPattern = /test\s*cases?|testcases?|tests?\s*passed|passed\s*tests?/i;

  for (const selector of selectorCandidates) {
    const elements = document.querySelectorAll(selector);
    for (const element of elements) {
      const text = element?.textContent || '';
      if (!testKeywordPattern.test(text)) {
        continue;
      }

      const passed = parsePassedTestCasesFromText(text);
      if (Number.isFinite(passed)) {
        return passed;
      }
    }
  }

  return parsePassedTestCasesFromText(document.body?.textContent || '');
}

function extractPassedTestCasesFromSubmissionPageWithRetry(maxWaitMs = 3000, intervalMs = 200) {
  return new Promise((resolve) => {
    const startTime = Date.now();

    const attempt = () => {
      const passed = extractPassedTestCasesFromSubmissionPage();
      if (Number.isFinite(passed)) {
        resolve(passed);
        return;
      }

      if (Date.now() - startTime >= maxWaitMs) {
        resolve(0);
        return;
      }

      setTimeout(attempt, intervalMs);
    };

    attempt();
  });
}

function extractSubmissionIdFromCurrentUrl() {
  const source = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const match = source.match(/\/submissions\/(\d+)(?:\/|$|\?|#)/);
  if (!match) {
    return null;
  }

  return match[1];
}

// Function to extract data from submissions detail page
function extractFromSubmissionsPage(submissionId, callback) {
  // Extract problem name from URL
  const problemMatch = window.location.pathname.match(/\/problems\/([^\/]+)/);
  const problemName = problemMatch ? problemMatch[1].replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : 'Unknown Problem';

  // Determine status from page content
  let status = 'unknown';
  const pageText = document.body.textContent;

  if (pageText.includes('Accepted') || pageText.includes('Success')) {
    status = 'accepted';
  } else if (pageText.includes('Wrong Answer') || pageText.includes('Time Limit') ||
             pageText.includes('Runtime Error') || pageText.includes('Failed')) {
    status = 'failed';
  }

  const numericSubmissionId = Number.parseInt(submissionId, 10);
  if (!Number.isFinite(numericSubmissionId) || numericSubmissionId <= 0) {
    extractPassedTestCasesFromSubmissionPageWithRetry(6000, 200).then((passedTestCases) => {
      callback({
        status,
        runtime: 'N/A',
        memory: 'N/A',
        testCases: {
          passed: passedTestCases
        },
        problemName,
        code: '',
        language: 'Unknown',
        timestamp: new Date().toISOString()
      });
    });
    return;
  }

  // Fetch submission details using GraphQL API
  fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      query: `
        query submissionDetails($submissionId: Int!) {
          submissionDetails(submissionId: $submissionId) {
            code
            runtime
            runtimeDisplay
            memory
            memoryDisplay
            timestamp
            lang {
              name
              verboseName
            }
            question {
              questionId
              titleSlug
            }
            statusCode
          }
        }
      `,
      variables: {
        submissionId: numericSubmissionId,
      },
    }),
  })
  .then(response => response.json())
  .then(async data => {
    const passedTestCases = await extractPassedTestCasesFromSubmissionPageWithRetry(6000, 200);

    if (data.data && data.data.submissionDetails) {
      const details = data.data.submissionDetails;

      // Override status with API data if available
      if (details.statusCode === 10) {
        status = 'accepted';
      } else if (details.statusCode !== 10) {
        status = 'failed';
      }

      const submissionData = {
        status,
        runtime: details.runtimeDisplay || 'N/A',
        memory: details.memoryDisplay || 'N/A',
        testCases: {
          passed: passedTestCases
        },
        problemName,
        code: details.code || '',
        language: details.lang ? details.lang.verboseName : 'Unknown',
        timestamp: new Date(details.timestamp * 1000).toISOString()
      };
      callback(submissionData);
    } else {
      callback({
        status,
        runtime: 'N/A',
        memory: 'N/A',
        testCases: {
          passed: passedTestCases
        },
        problemName,
        code: '',
        language: 'Unknown',
        timestamp: new Date().toISOString()
      });
    }
  })
  .catch(error => {
    console.error('LeetCode Tracker: Error fetching submission details:', error);
    extractPassedTestCasesFromSubmissionPageWithRetry(6000, 200).then((passedTestCases) => {
      callback({
        status,
        runtime: 'N/A',
        memory: 'N/A',
        testCases: {
          passed: passedTestCases
        },
        problemName,
        code: '',
        language: 'Unknown',
        timestamp: new Date().toISOString()
      });
    });
  });
}

// Function to extract problem name
function extractProblemName() {
  // Try multiple selectors for problem title
  const titleSelectors = [
    '.css-v3d350',
    '.question-title',
    '[data-cy="question-title"]',
    'h1',
    'h2',
    'h3'
  ];

  for (const selector of titleSelectors) {
    const element = document.querySelector(selector);
    if (element && element.textContent.trim()) {
      let title = element.textContent.trim();
      // Clean up the title (remove extra spaces, etc.)
      title = title.replace(/\s+/g, ' ');
      return title;
    }
  }

  // Fallback: extract from URL
  const urlMatch = window.location.pathname.match(/\/problems\/([^\/]+)/);
  if (urlMatch) {
    const problemSlug = urlMatch[1];
    const title = problemSlug.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    return title;
  }

  return 'Unknown Problem';
}

// DOM utility functions
function $x(xpath) {
  const snapshot = document.evaluate(
    xpath,
    document,
    null,
    XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
    null
  );
  return [...Array(snapshot.snapshotLength)].map((_, i) => snapshot.snapshotItem(i));
}

function waitForElementsByXpath(xpath) {
  return new Promise(resolve => {
    const elements = $x(xpath);
    if (elements.length) {
      return resolve(elements);
    }

    const observer = new MutationObserver(() => {
      const elements = $x(xpath);
      if (elements.length) {
        resolve(elements);
        observer.disconnect();
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
}

// Function to reset code using LeetCode's reset button
async function resetCode() {
  try {
    // Wait for the reset button (using 2023 icon paths, may need update for 2026)
    const resetIconPath1 = 'M5.725 9.255h2.843a1 1 0 110 2H3.2a1 1 0 01-1-1V4.887a1 1 0 012 0v3.056l2.445-2.297a9.053 9.053 0 11-2.142 9.415 1 1 0 011.886-.665 7.053 7.053 0 1010.064-8.515 7.063 7.063 0 00-8.417 1.202L5.725 9.255z';
    const resetIconPath2 = 'M40 224c-13.3 0-24-10.7-24-24V56c0-13.3 10.7-24 24-24s24 10.7 24 24v80.1l20-23.5C125 63.4 186.9 32 256 32c123.7 0 224 100.3 224 224s-100.3 224-224 224c-50.4 0-97-16.7-134.4-44.8c-10.6-8-12.7-23-4.8-33.6s23-12.7 33.6-4.8C179.8 418.9 216.3 432 256 432c97.2 0 176-78.8 176-176s-78.8-176-176-176c-54.3 0-102.9 24.6-135.2 63.4l-.1 .2 0 0L93.1 176H184c13.3 0 24 10.7 24 24s-10.7 24-24 24H40z';

    const [resetButton] = await waitForElementsByXpath(
      `//*[@id="editor"]//button[.//*[(@d="${resetIconPath1}" or @d="${resetIconPath2}")]]`
    );

    if (!resetButton) {
      return;
    }

    resetButton.click();

    // Wait a bit for dialog
    await new Promise(resolve => setTimeout(resolve, 300));

    // Find and click confirm button
    const message = 'Your current code will be discarded and reset to the default code!';
    const [confirmButton] = await waitForElementsByXpath(
      `//*[@role="dialog" and contains(., "${message}")]//button[contains(., "Confirm")]`
    );

    if (confirmButton) {
      confirmButton.click();
    }

  } catch (error) {
    console.error('LeetCode Tracker: Error resetting code:', error);
  }
}

// Function to hide distracting elements
function hideDistractingElements() {
  let hideElementsScheduled = false;

  const scheduleHideElements = () => {
    if (hideElementsScheduled) {
      return;
    }

    hideElementsScheduled = true;
    setTimeout(() => {
      hideElementsScheduled = false;
      hideElements();
    }, 200);
  };

  // Function to hide elements
  const hideElements = () => {
    let hiddenCount = 0;

    // Hide Premium badge
    const premiumBadges = document.querySelectorAll('span');
    premiumBadges.forEach(badge => {
      if (badge.textContent.trim() === 'Premium' && badge.classList.contains('display-none') && badge.style.display !== 'none') {
        badge.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Stopwatch button
    const stopwatchButtons = document.querySelectorAll('[aria-label="Stopwatch"]');
    stopwatchButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Invite button
    const inviteButtons = document.querySelectorAll('[aria-label="Invite"]');
    inviteButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Settings button
    const settingsButton = document.getElementById('nav-setting-btn');
    if (settingsButton && settingsButton.style.display !== 'none') {
      settingsButton.style.setProperty('display', 'none', 'important');
      hiddenCount++;
    }

    // Hide Daily Question button
    const dailyQuestionButtons = document.querySelectorAll('[aria-label="Daily Question"]');
    dailyQuestionButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Layout manager button
    const layoutButton = document.getElementById('qd-layout-manager-btn');
    if (layoutButton && layoutButton.style.display !== 'none') {
      layoutButton.style.setProperty('display', 'none', 'important');
      hiddenCount++;
    }

    // Hide Ask Leet buttons
    const askLeetButtons = document.querySelectorAll('[aria-label="Ask Leet"]');
    askLeetButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Note buttons
    const noteButtons = document.querySelectorAll('[aria-label="Note"]');
    noteButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Notes panel widget ("Write your notes here")
    const notesEditors = document.querySelectorAll('textarea[placeholder="Write your notes here"]');
    notesEditors.forEach(editor => {
      const notesContainer = editor.closest('div.flex.flex-col.gap-2');
      if (notesContainer && notesContainer.style.display !== 'none') {
        notesContainer.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Upgrade to premium button
    const upgradeButtons = document.querySelectorAll('[aria-label="Upgrade to premium to use debugger"]');
    upgradeButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Problem List navigation elements
    const problemListNavs = document.querySelectorAll('.group\\/nav-back');
    problemListNavs.forEach(nav => {
      if (nav.style.display !== 'none') {
        nav.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Prev/Next question buttons
    const prevButtons = document.querySelectorAll('[aria-label="Prev Question"]');
    prevButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    const nextButtons = document.querySelectorAll('[aria-label="Next Question"]');
    nextButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Pick one (shuffle) button
    const shuffleButtons = document.querySelectorAll('[aria-label="Pick one"]');
    shuffleButtons.forEach(button => {
      if (button.style.display !== 'none') {
        button.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Editorial tab
    const editorialTabs = document.querySelectorAll('[data-layout-path="/ts0/tb1"]');
    editorialTabs.forEach(tab => {
      if (tab.style.display !== 'none') {
        tab.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Solutions tab
    const solutionsTabs = document.querySelectorAll('[data-layout-path="/ts0/tb2"]');
    solutionsTabs.forEach(tab => {
      if (tab.style.display !== 'none') {
        tab.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide Submissions tab button content
    const submissionsTabContents = document.querySelectorAll('.flexlayout__tab_button_content #submissions_tab');
    submissionsTabContents.forEach(tabContent => {
      const target = tabContent.closest('.flexlayout__tab_button_content');
      if (target && target.style.display !== 'none') {
        target.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide submissions panel header row ("All Submissions" with back arrow/link icon)
    const allSubmissionsHeaderCandidates = document.querySelectorAll('div.lc-md\\:h-8.flex.h-10.w-full.flex-none.items-center.justify-between.gap-2.border-b.px-2.py-1.border-border-quaternary.dark\\:border-border-quaternary');
    allSubmissionsHeaderCandidates.forEach(header => {
      const headerText = (header.textContent || '').replace(/\s+/g, ' ').trim();
      if (headerText.includes('All Submissions') && header.style.display !== 'none') {
        header.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide specific unselected tab button at /ts0/tb4
    const ts0tb4Tabs = document.querySelectorAll('[data-layout-path="/ts0/tb4"].flexlayout__tab_button');
    ts0tb4Tabs.forEach(tab => {
      if (tab.style.display !== 'none') {
        tab.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Disable Submissions tab button at /ts0/tb3
    const submissionsTabButtons = document.querySelectorAll('[data-layout-path="/ts0/tb3"].flexlayout__tab_button');
    submissionsTabButtons.forEach(tab => {
      if (tab.style.pointerEvents !== 'none') {
        tab.style.setProperty('pointer-events', 'none', 'important');
        tab.style.setProperty('opacity', '0.45', 'important');
        tab.style.setProperty('cursor', 'not-allowed', 'important');
        tab.setAttribute('aria-disabled', 'true');
        tab.setAttribute('tabindex', '-1');
        hiddenCount++;
      }
    });

    // Keep LeetCode logo visible and remove href from logo anchor
    const logoLinks = document.querySelectorAll('a.mr-2.self-center, a[href="/"]');
    logoLinks.forEach(link => {
      if (link.style.display === 'none') {
        link.style.removeProperty('display');
      }

      if (link.getAttribute('href') === '/') {
        link.removeAttribute('href');
        hiddenCount++;
      }
    });

    // Disable redirect to LeetCode support article (circle-question help icon)
    const supportArticleLinks = document.querySelectorAll('a[href^="https://support.leetcode.com/hc/en-us/articles/"]');
    supportArticleLinks.forEach(link => {
      if (link.getAttribute('href')) {
        link.removeAttribute('href');
        link.removeAttribute('target');
        link.removeAttribute('rel');
        link.style.setProperty('pointer-events', 'none', 'important');
        link.style.setProperty('cursor', 'default', 'important');
        link.setAttribute('aria-disabled', 'true');
        link.setAttribute('tabindex', '-1');
        hiddenCount++;
      }
    });

    // Disable expand/restore button (diagonal arrows icon)
    const expandButtonIcons = document.querySelectorAll('svg path[d*="M6.414 19H10"][d*="M17.586 5H14"]');
    expandButtonIcons.forEach(iconPath => {
      const button = iconPath.closest('button');
      if (button && !button.disabled) {
        button.disabled = true;
        button.style.setProperty('pointer-events', 'none', 'important');
        button.style.setProperty('opacity', '0.45', 'important');
        button.style.setProperty('cursor', 'not-allowed', 'important');
        button.setAttribute('aria-disabled', 'true');
        hiddenCount++;
      }
    });

    // Disable bookmark button
    const bookmarkButtonIcons = document.querySelectorAll('svg[data-icon="bookmark"]');
    bookmarkButtonIcons.forEach(icon => {
      const button = icon.closest('button');
      if (button && !button.disabled) {
        button.disabled = true;
        button.style.setProperty('pointer-events', 'none', 'important');
        button.style.setProperty('opacity', '0.45', 'important');
        button.style.setProperty('cursor', 'not-allowed', 'important');
        button.setAttribute('aria-disabled', 'true');
        hiddenCount++;
      }
    });

    // Disable curly-brackets button
    const curlyBracketsIcons = document.querySelectorAll('svg[data-icon="brackets-curly"]');
    curlyBracketsIcons.forEach(icon => {
      const button = icon.closest('button');
      if (button && !button.disabled) {
        button.disabled = true;
        button.style.setProperty('pointer-events', 'none', 'important');
        button.style.setProperty('opacity', '0.45', 'important');
        button.style.setProperty('cursor', 'not-allowed', 'important');
        button.setAttribute('aria-disabled', 'true');
        hiddenCount++;
      }
    });

    // Hide user menu dropdown
    const userMenu = document.getElementById('web-user-menu');
    if (userMenu && userMenu.style.display !== 'none') {
      userMenu.style.setProperty('display', 'none', 'important');
      hiddenCount++;
    }

    // Hide advertisement elements
    const adElements = document.querySelectorAll('.mt-6.flex.flex-col.gap-3');
    adElements.forEach(ad => {
      // Check if this element contains an advertisement (look for ad-related content)
      const adContent = ad.textContent || ad.innerText || '';
      const hasAdContent = adContent.includes('Advertisement') ||
                          ad.querySelector('ins.adsbygoogle') ||
                          ad.querySelector('[data-ad-client]') ||
                          ad.querySelector('.ads-loaded');

      if (hasAdContent && ad.style.display !== 'none') {
        ad.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide discussion footer elements (like/dislike buttons, comment section)
    const footerElements = document.querySelectorAll('.flex.w-full.items-center.justify-between.gap-2.p-1.bg-layer-01');
    footerElements.forEach(footer => {
      // Check if this element contains discussion/interaction buttons
      const hasThumbsUp = footer.querySelector('[data-prefix="far"][data-icon="thumbs-up"]') ||
                         footer.querySelector('.fa-thumbs-up');
      const hasThumbsDown = footer.querySelector('[data-prefix="far"][data-icon="thumbs-down"]') ||
                           footer.querySelector('.fa-thumbs-down');
      const hasComment = footer.querySelector('[data-prefix="far"][data-icon="comment"]') ||
                        footer.querySelector('.fa-comment');
      const hasOnlineCount = footer.textContent.includes('Online');

      if ((hasThumbsUp || hasThumbsDown || hasComment || hasOnlineCount) && footer.style.display !== 'none') {
        footer.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    // Hide "Solved" status indicator
    const solvedElements = document.querySelectorAll('.text-body.flex.flex-none.items-center.gap-1.py-1\\.5.text-text-secondary.dark\\:text-text-secondary');
    solvedElements.forEach(element => {
      // Check if this element contains "Solved" text and a checkmark SVG
      const hasSolvedText = element.textContent.includes('Solved');
      const hasCheckmark = element.querySelector('svg path[d*="M12.598 7a5.6 5.6 0 11-3.15-5.037m2.1 1.537l-4.9 4.9-1.4-1.4"]');

      if (hasSolvedText && hasCheckmark && element.style.display !== 'none') {
        element.style.setProperty('display', 'none', 'important');
        hiddenCount++;
      }
    });

    if (hiddenCount > 0) {
      return;
    }
  };

  // Hide immediately
  hideElements();

  // Set up MutationObserver to watch for new elements
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        scheduleHideElements();
      }
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  setTimeout(hideElements, 1500);

  // Stop after 60 seconds
  setTimeout(() => {
    observer.disconnect();
  }, 60000);
}

// Main monitoring function using MutationObserver for submit button
// Function to monitor submissions
function monitorSubmissions() {
  // Find the submit button with multiple fallback selectors
  const submitButtonSelectors = [
    'button[data-e2e-locator="console-submit-button"]',
    'button[data-cy="submit-code-btn"]',
    'button[data-e2e="code-submit-button"]',
    '.submit__2ISl',
    'button.submit',
    'button[data-cy="submit-btn"]',
    'button[type="submit"]',
    'button:contains("Submit")',
    'button:contains("Run Code")'  // Sometimes submit is called Run Code
  ];

  let submitButton = null;

  // Try to find submit button
  for (const selector of submitButtonSelectors) {
    try {
      if (selector.includes(':contains')) {
        // Handle text-based selectors
        const text = selector.match(/:contains\("([^"]+)"\)/)[1];
        const buttons = document.querySelectorAll('button');
        for (const button of buttons) {
          if (button.textContent.trim().toLowerCase().includes(text.toLowerCase())) {
            submitButton = button;
            break;
          }
        }
      } else {
        submitButton = document.querySelector(selector);
      }

      if (submitButton) {
        break;
      }
    } catch (e) {
      // Ignore invalid selector attempts
    }
  }

  // If not found, try to find by text content
  if (!submitButton) {
    const buttons = document.querySelectorAll('button');
    for (const button of buttons) {
      const text = button.textContent.trim().toLowerCase();
      if (text.includes('submit') || text.includes('run code') || text.includes('execute')) {
        submitButton = button;
        break;
      }
    }
  }

  if (!submitButton) {
    // Retry after a longer delay
    setTimeout(monitorSubmissions, 2000);
    return;
  }

  if (submitButton.dataset.leetcodeTrackerSubmitAttached === 'true') {
    return;
  }

  submitButton.dataset.leetcodeTrackerSubmitAttached = 'true';

  // Add click listener to submit button
  submitButton.addEventListener('click', () => {
    // Wait for submission result to appear
    waitForSubmissionResult();
  });
}

// Function to wait for submission result
function waitForSubmissionResult() {
  let attempts = 0;
  const maxAttempts = 60; // 30 seconds

  const checkForResult = () => {
    attempts++;
    // Check for various success/failure indicators
    const resultSelectors = [
      '[data-e2e="submission-result"]',
      '.submission-result',
      '.result-container',
      '.ant-card-body',
      '.success',
      '.accepted',
      '.wrong-answer',
      '.time-limit-exceeded',
      '.runtime-error',
      '[data-cy="result"]',
      '.result-panel'
    ];

    let resultElement = null;
    for (const selector of resultSelectors) {
      resultElement = document.querySelector(selector);
      if (resultElement) {
        break;
      }
    }

    // Also check for text in the page
    const bodyText = document.body.textContent;
    const hasResult = bodyText.includes('Accepted') ||
                     bodyText.includes('Wrong Answer') ||
                     bodyText.includes('Time Limit') ||
                     bodyText.includes('Runtime Error') ||
                     bodyText.includes('Memory Limit') ||
                     bodyText.includes('Compilation Error');

    if (resultElement || hasResult) {
      // Extract submission data
      setTimeout(() => {
        extractSubmissionData();
      }, 1000); // Wait a bit for data to load

      return;
    }

    if (attempts < maxAttempts) {
      setTimeout(checkForResult, 500);
    } else {
      return;
    }
  };

  checkForResult();
}

// Function to extract submission data
function extractSubmissionData() {
  const problemName = extractProblemName();

  // Try to get submission details from the page
  const submissionData = {
    problemName,
    status: 'unknown',
    runtime: 'N/A',
    memory: 'N/A',
    testCases: { passed: 0 },
    language: 'Unknown',
    code: '',
    timestamp: new Date().toISOString()
  };

  // Check status from page text
  const bodyText = document.body.textContent;
  if (bodyText.includes('Accepted')) {
    submissionData.status = 'accepted';
  } else if (bodyText.includes('Wrong Answer')) {
    submissionData.status = 'failed';
  } else if (bodyText.includes('Time Limit')) {
    submissionData.status = 'failed';
  } else if (bodyText.includes('Runtime Error')) {
    submissionData.status = 'failed';
  }

  // Try to extract runtime, memory, etc.
  const runtimeMatch = bodyText.match(/Runtime:?\s*([\d.]+\s*\w+)/i);
  if (runtimeMatch) {
    submissionData.runtime = runtimeMatch[1];
  }

  const memoryMatch = bodyText.match(/Memory:?\s*([\d.]+\s*\w+)/i);
  if (memoryMatch) {
    submissionData.memory = memoryMatch[1];
  }

  // Try to get test cases
    const testMatch = bodyText.match(/(\d+)\s*\/\s*(\d+)\s*test/i);
    if (testMatch) {
    submissionData.testCases.passed = parseInt(testMatch[1]);
  }

  // Try to get language
  const langSelectors = [
    '[data-cy="lang-select"]',
    '.lang-selector',
    'select[name="lang"]',
    '.language-selector'
  ];

  for (const selector of langSelectors) {
    const langElement = document.querySelector(selector);
    if (langElement) {
      submissionData.language = langElement.value || langElement.textContent;
      break;
    }
  }

  // Try to get code
  const codeSelectors = [
    '[data-cy="code-editor"] textarea',
    '.code-editor textarea',
    'textarea.monaco-editor',
    '.monaco-editor textarea'
  ];

  for (const selector of codeSelectors) {
    const codeElement = document.querySelector(selector);
    if (codeElement && codeElement.value) {
      submissionData.code = codeElement.value;
      break;
    }
  }

  // Send to background script
  persistLeetcodeSubmissionResponse(submissionData);

  chrome.runtime.sendMessage({
    type: 'submissionData',
    data: submissionData
  });

  // Store locally if accepted
  if (submissionData.status === 'accepted' && problemName) {
    chrome.storage.local.get(['solvedProblems'], (result) => {
      const solved = result.solvedProblems || [];
      if (!solved.includes(problemName)) {
        solved.push(problemName);
        chrome.storage.local.set({ solvedProblems: solved });
      }
    });
  }
}

function initLeetcodeMonitoringForActiveTestSession() {
  chrome.storage.local.get(['testNavigationData'], (result) => {
    const navigationData = result.testNavigationData;
    if (!navigationData || !navigationData.testId || navigationData.isTestSessionActive !== true) {
      return;
    }

    const leetcodeUrls = normalizeLeetcodeUrls(navigationData.leetcodeQuestions);
    const onTrackedTestPage = Boolean(navigationData.testUrl) && window.location.href.startsWith(navigationData.testUrl);
    const onTrackedLeetcodePage = leetcodeUrls.some((url) => window.location.href.startsWith(url));

    if (!onTrackedTestPage && !onTrackedLeetcodePage) {
      return;
    }

    if (!onTrackedLeetcodePage) {
      return;
    }

    resetCode();
    hideDistractingElements();

    if (window.location.pathname.includes('/submissions/')) {
      const submissionId = extractSubmissionIdFromCurrentUrl();
      extractFromSubmissionsPage(submissionId, (data) => {
        if (data) {
          persistLeetcodeSubmissionResponse(data);
          chrome.runtime.sendMessage({
            type: 'submissionData',
            data
          });
        }
      });

      return;
    }

    monitorSubmissions();
  });
}

initLeetcodeMonitoringForActiveTestSession();