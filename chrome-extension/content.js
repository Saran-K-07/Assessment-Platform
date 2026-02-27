// content.js - Content script for extracting LeetCode submission data

console.log('LeetCode Tracker: Content script loaded');

function parseLeetcodeTitleFromUrl(url) {
  if (!url) {
    return 'LeetCode Question';
  }

  try {
    const parsedUrl = new URL(url);
    const match = parsedUrl.pathname.match(/\/problems\/([^\/]+)/);
    if (!match) {
      return url;
    }

    return match[1]
      .split('-')
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  } catch {
    return url;
  }
}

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

let testNavigationTimerInterval = null;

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
  overlay.style.background = '#111827';
  overlay.style.color = '#ffffff';
  overlay.style.padding = '10px 16px';
  overlay.style.boxSizing = 'border-box';
  overlay.style.borderBottom = '1px solid #1f2937';
  overlay.style.boxShadow = '0 2px 10px rgba(0,0,0,0.2)';
  overlay.style.zIndex = '2147483647';
  overlay.style.fontFamily = 'Arial, sans-serif';
  overlay.style.fontSize = '13px';

  overlay.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px;">
      <div style="display:flex;flex-direction:column;justify-content:center;min-width:220px;max-width:36%;">
        <div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d1d5db;">${userEmail}</div>
        <div style="color:#93c5fd;font-weight:600;">${questionText}</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:center;gap:8px;flex:1;">
        <button id="test-nav-prev" style="padding:6px 10px;cursor:pointer;">Previous</button>
        <button id="test-nav-open" style="padding:6px 10px;cursor:pointer;">Open Current</button>
        <button id="test-nav-next" style="padding:6px 10px;cursor:pointer;">Next</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:170px;max-width:30%;">
        <span id="test-nav-timer" style="font-weight:700;color:#fbbf24;">--:--</span>
        <button id="test-nav-end" style="padding:6px 10px;cursor:pointer;">End</button>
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
        endTestSession();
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
    endTestSession();
  });
}

function initTestNavigationOverlay() {
  chrome.storage.local.get(['testNavigationData'], (result) => {
    const navigationData = result.testNavigationData;
    if (!navigationData || !navigationData.testUrl) {
      return;
    }

    const onTestPage = window.location.href.startsWith(navigationData.testUrl);
    const leetcodeUrls = normalizeLeetcodeUrls(navigationData.leetcodeQuestions);
    const onLeetcodeTarget = leetcodeUrls.some((url) => window.location.href.startsWith(url));

    if (!onTestPage && !onLeetcodeTarget) {
      return;
    }

    if (onTestPage && navigationData.phase !== 'mcq') {
      setNavigationData({ phase: 'mcq', currentLeetcodeIndex: -1 });
      createNavigationOverlay({ ...navigationData, phase: 'mcq', currentLeetcodeIndex: -1 });
      return;
    }

    if (onTestPage) {
      const currentMcqIndex = readMcqQuestionIndexFromCurrentUrl();
      setNavigationData({ phase: 'mcq', currentMcqIndex, currentLeetcodeIndex: -1 });
      createNavigationOverlay({ ...navigationData, phase: 'mcq', currentMcqIndex, currentLeetcodeIndex: -1 });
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
  // Get current answers from the test page
  // Since we can't directly access the test page's state, we'll send a message to get the answers
  window.postMessage({
    type: 'getTestAnswers'
  }, '*');
  
  // Listen for the response
  const handleResponse = (event) => {
    if (event.data.type === 'testAnswers') {
      const answers = event.data.answers;
      const testId = sessionStorage.getItem('currentTestId');
      
      if (!testId) {
        alert('No test ID found. Please start a test first.');
        return;
      }
      
      // Submit the answers directly to the server
      fetch(`http://localhost:3000/api/tests/${testId}/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ answers }),
      })
      .then(response => response.json())
      .then(data => {
        if (data.success) {
          alert('Test submitted successfully!');
          // Clear session storage
          sessionStorage.removeItem('testQuestions');
          sessionStorage.removeItem('currentTestId');
          // Hide the sidebar
          const sidebar = document.getElementById('question-sidebar') || document.getElementById('test-sidebar');
          if (sidebar) sidebar.style.display = 'none';
        } else {
          alert('Failed to submit test: ' + (data.message || 'Unknown error'));
        }
      })
      .catch(error => {
        console.error('Error submitting test:', error);
        alert('Error submitting test. Please try again.');
      });
      
      // Clean up
      window.removeEventListener('message', handleResponse);
    }
  };
  
  window.addEventListener('message', handleResponse);
  
  // Timeout after 5 seconds
  setTimeout(() => {
    window.removeEventListener('message', handleResponse);
  }, 5000);
}

function navigateToQuestion(questionId) {
  if (window.location.hostname === 'leetcode.com' || 
      (window.location.protocol === 'file:' && window.location.pathname.includes('test.html'))) {
    // On LeetCode, handle navigation based on question type
    if (questionId >= 1 && questionId <= 5) {
      // MCQ question - go back to test page
      const testUrl = localStorage.getItem('testUrl') || 'http://localhost:5175';
      const url = new URL(testUrl);
      url.searchParams.set('navigateTo', questionId.toString());
      window.location.href = url.toString();
    } else {
      // Coding question - navigate to that LeetCode problem
      // Get the URL from stored data
      const codingUrls = JSON.parse(sessionStorage.getItem('codingQuestionUrls') || '{}');
      const leetCodeUrl = codingUrls[questionId];
      
      if (leetCodeUrl) {
        // Update stored question info
        sessionStorage.setItem('currentQuestionId', questionId.toString());
        sessionStorage.setItem('currentQuestionUrl', leetCodeUrl);
        sessionStorage.setItem('questionType', 'coding');
        
        // Navigate to the LeetCode problem
        window.location.href = leetCodeUrl;
      }
    }
  } else {
    // Send message to main test window
    window.postMessage({
      type: 'navigateToQuestion',
      questionId: questionId
    }, '*');
  }
}

// Listen for messages from main test window
window.addEventListener('message', (event) => {
  // Navigation sidebar functionality removed
});

// Function to detect submission results using MutationObserver
function detectSubmissionResult() {
  return new Promise((resolve) => {
    // Look for submission result container
    const resultContainer = document.querySelector('[data-e2e="submission-result"]') ||
                           document.querySelector('.submission-result') ||
                           document.querySelector('.result-container') ||
                           document.querySelector('.ant-card-body');

    if (resultContainer) {
      console.log('LeetCode Tracker: Found result container');

      // Check for success indicators
      const successElements = resultContainer.querySelectorAll('*');
      for (const element of successElements) {
        const text = element.textContent.trim();
        if (text.includes('Accepted') || text.includes('Success') || text.includes('All tests passed')) {
          console.log('LeetCode Tracker: Found success text:', text);
          resolve('accepted');
          return;
        }
      }

      // Check for failure indicators
      const errorElements = resultContainer.querySelectorAll('*');
      for (const element of errorElements) {
        const text = element.textContent.trim();
        if (text.includes('Wrong Answer') || text.includes('Time Limit Exceeded') ||
            text.includes('Runtime Error') || text.includes('Failed')) {
          console.log('LeetCode Tracker: Found failure text:', text);
          resolve('failed');
          return;
        }
      }
    }

    // Fallback: check entire page for common success/failure text (excluding style/script elements)
    const allElements = document.querySelectorAll('*:not(style):not(script)');
    for (const element of allElements) {
      const text = element.textContent.trim();
      if (text === 'Accepted' || text === 'Success') {
        console.log('LeetCode Tracker: Found success text on page:', text);
        resolve('accepted');
        return;
      }
      if (text.includes('Wrong Answer') || text.includes('Time Limit') ||
          text.includes('Runtime Error')) {
        console.log('LeetCode Tracker: Found failure text on page:', text);
        resolve('failed');
        return;
      }
    }

    resolve(null);
  });
}

// Function to extract data from submissions detail page
function extractFromSubmissionsPage(submissionId, callback) {
  console.log('LeetCode Tracker: extractFromSubmissionsPage called with ID:', submissionId);

  // Extract problem name from URL
  const problemMatch = window.location.pathname.match(/\/problems\/([^\/]+)/);
  const problemName = problemMatch ? problemMatch[1].replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()) : 'Unknown Problem';
  console.log('LeetCode Tracker: Problem name:', problemName);

  // Determine status from page content
  let status = 'unknown';
  const pageText = document.body.textContent;

  if (pageText.includes('Accepted') || pageText.includes('Success')) {
    status = 'accepted';
  } else if (pageText.includes('Wrong Answer') || pageText.includes('Time Limit') ||
             pageText.includes('Runtime Error') || pageText.includes('Failed')) {
    status = 'failed';
  }

  console.log('LeetCode Tracker: Determined status:', status);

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
            totalCorrect
            totalTestcases
            statusCode
          }
        }
      `,
      variables: {
        submissionId: parseInt(submissionId),
      },
    }),
  })
  .then(response => response.json())
  .then(data => {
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
          passed: details.totalCorrect || 0,
          total: details.totalTestcases || 0
        },
        problemName,
        code: details.code || '',
        language: details.lang ? details.lang.verboseName : 'Unknown',
        timestamp: new Date(details.timestamp * 1000).toISOString()
      };

      console.log('LeetCode Tracker: Extracted submission data from API');
      callback(submissionData);
    } else {
      console.log('LeetCode Tracker: No submission details found in API response');
      callback(null);
    }
  })
  .catch(error => {
    console.error('LeetCode Tracker: Error fetching submission details:', error);
    callback(null);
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
      console.log('LeetCode Tracker: Found problem title:', title);
      return title;
    }
  }

  // Fallback: extract from URL
  const urlMatch = window.location.pathname.match(/\/problems\/([^\/]+)/);
  if (urlMatch) {
    const problemSlug = urlMatch[1];
    const title = problemSlug.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
    console.log('LeetCode Tracker: Extracted problem title from URL:', title);
    return title;
  }

  console.log('LeetCode Tracker: Could not extract problem name');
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

function waitForElement(selector) {
  return new Promise(resolve => {
    const element = document.querySelector(selector);
    if (element) {
      return resolve(element);
    }

    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector);
      if (element) {
        resolve(element);
        observer.disconnect();
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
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
  console.log('LeetCode Tracker: Attempting to reset code using reset button');

  try {
    // Wait for the reset button (using 2023 icon paths, may need update for 2026)
    const resetIconPath1 = 'M5.725 9.255h2.843a1 1 0 110 2H3.2a1 1 0 01-1-1V4.887a1 1 0 012 0v3.056l2.445-2.297a9.053 9.053 0 11-2.142 9.415 1 1 0 011.886-.665 7.053 7.053 0 1010.064-8.515 7.063 7.063 0 00-8.417 1.202L5.725 9.255z';
    const resetIconPath2 = 'M40 224c-13.3 0-24-10.7-24-24V56c0-13.3 10.7-24 24-24s24 10.7 24 24v80.1l20-23.5C125 63.4 186.9 32 256 32c123.7 0 224 100.3 224 224s-100.3 224-224 224c-50.4 0-97-16.7-134.4-44.8c-10.6-8-12.7-23-4.8-33.6s23-12.7 33.6-4.8C179.8 418.9 216.3 432 256 432c97.2 0 176-78.8 176-176s-78.8-176-176-176c-54.3 0-102.9 24.6-135.2 63.4l-.1 .2 0 0L93.1 176H184c13.3 0 24 10.7 24 24s-10.7 24-24 24H40z';

    const [resetButton] = await waitForElementsByXpath(
      `//*[@id="editor"]//button[.//*[(@d="${resetIconPath1}" or @d="${resetIconPath2}")]]`
    );

    if (!resetButton) {
      console.log('LeetCode Tracker: Reset button not found');
      return;
    }

    console.log('LeetCode Tracker: Found reset button, clicking...');
    resetButton.click();

    // Wait a bit for dialog
    await new Promise(resolve => setTimeout(resolve, 300));

    // Find and click confirm button
    const message = 'Your current code will be discarded and reset to the default code!';
    const [confirmButton] = await waitForElementsByXpath(
      `//*[@role="dialog" and contains(., "${message}")]//button[contains(., "Confirm")]`
    );

    if (confirmButton) {
      console.log('LeetCode Tracker: Found confirm button, clicking...');
      confirmButton.click();
      console.log('LeetCode Tracker: Code reset successfully');
    } else {
      console.log('LeetCode Tracker: Confirm button not found');
    }

  } catch (error) {
    console.error('LeetCode Tracker: Error resetting code:', error);
  }
}

// Function to hide distracting elements
function hideDistractingElements() {
  console.log('LeetCode Tracker: Starting to hide distracting elements');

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

    // Hide main navigation bar (contains logo and navigation)
    const logoLinks = document.querySelectorAll('a[href="/"]');
    logoLinks.forEach(link => {
      // Find the parent container that holds the navigation
      const navContainer = link.closest('div.flex.min-w-\\[240px\\]');
      if (navContainer && navContainer.style.display !== 'none') {
        navContainer.style.setProperty('display', 'none', 'important');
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
        console.log('LeetCode Tracker: Hidden advertisement element');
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
        console.log('LeetCode Tracker: Hidden discussion footer element');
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
        console.log('LeetCode Tracker: Hidden "Solved" status indicator');
      }
    });

    if (hiddenCount > 0) {
      console.log(`LeetCode Tracker: Hidden ${hiddenCount} distracting elements`);
    }
  };

  // Hide immediately
  hideElements();

  // Set up MutationObserver to watch for new elements
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
        hideElements();
      }
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  // Also hide periodically
  const hideInterval = setInterval(hideElements, 1000);

  // Stop after 60 seconds
  setTimeout(() => {
    clearInterval(hideInterval);
    observer.disconnect();
    console.log('LeetCode Tracker: Stopped hiding distracting elements');
  }, 60000);

  console.log('LeetCode Tracker: Element hiding system active');
}

// Function to extract code and other details from the page
function extractCode(callback) {
  console.log('LeetCode Tracker: Extracting code and details');

  // Try to find the code from Monaco editor or textarea
  let code = '';
  let language = 'Unknown';

  // First, try to find the hidden textarea that Monaco uses
  const textareas = document.querySelectorAll('textarea');
  for (const textarea of textareas) {
    if (textarea.value && textarea.value.length > 50 && 
        (textarea.value.includes('class') || textarea.value.includes('def') || textarea.value.includes('function') || textarea.value.includes('int main'))) {
      code = textarea.value;
      console.log('LeetCode Tracker: Found code in textarea');
      break;
    }
  }

  // If not found, try Monaco editor lines
  if (!code) {
    const monacoEditor = document.querySelector('.monaco-editor');
    if (monacoEditor) {
      const lines = monacoEditor.querySelectorAll('.view-line');
      if (lines.length > 0) {
        code = Array.from(lines).map(line => line.textContent || '').join('\n');
        console.log('LeetCode Tracker: Found code in Monaco editor lines');
      }
    }
  }

  // Fallback: look for pre or code elements with substantial content
  if (!code) {
    const codeElements = document.querySelectorAll('pre, code');
    for (const element of codeElements) {
      const content = element.textContent || element.innerText;
      if (content && content.length > 50 && 
          (content.includes('class') || content.includes('def') || content.includes('function') || content.includes('int main'))) {
        code = content;
        console.log('LeetCode Tracker: Found code in pre/code element');
        break;
      }
    }
  }

  // Try to detect language from page
  const langSelectors = [
    '[data-cy="lang-select"]',
    '.lang-selector',
    '.language-selector',
    'select[name="lang"]',
    '.ant-select-selection-item'
  ];
  for (const selector of langSelectors) {
    const langElement = document.querySelector(selector);
    if (langElement) {
      language = langElement.textContent.trim() || langElement.value || langElement.getAttribute('title');
      if (language) {
        console.log('LeetCode Tracker: Detected language:', language);
        break;
      }
    }
  }

  // If language still unknown, try to infer from code
  if (language === 'Unknown' && code) {
    if (code.includes('class ') && code.includes('public static void main')) language = 'Java';
    else if (code.includes('def ')) language = 'Python';
    else if (code.includes('function') && code.includes('var ')) language = 'JavaScript';
    else if (code.includes('int main')) language = 'C++';
    else if (code.includes('#include')) language = 'C';
    console.log('LeetCode Tracker: Inferred language:', language);
  }

  // Extract runtime, memory, test cases from result container
  let runtime = 'N/A';
  let memory = 'N/A';
  let testCases = { passed: 0, total: 0 };

  const resultContainer = document.querySelector('[data-e2e="submission-result"]') ||
                         document.querySelector('.submission-result') ||
                         document.querySelector('.result-container') ||
                         document.querySelector('.ant-card-body') ||
                         document.querySelector('.success') ||
                         document.querySelector('.error');

  if (resultContainer) {
    const text = resultContainer.textContent;
    console.log('LeetCode Tracker: Result container text:', text.substring(0, 200));

    const runtimeMatch = text.match(/Runtime:?\s*([\d.]+)\s*ms/i) || text.match(/(\d+)\s*ms/i);
    if (runtimeMatch) runtime = runtimeMatch[1] + ' ms';

    const memoryMatch = text.match(/Memory:?\s*([\d.]+)\s*MB/i) || text.match(/(\d+(?:\.\d+)?)\s*MB/i);
    if (memoryMatch) memory = memoryMatch[1] + ' MB';

    const testMatch = text.match(/(\d+)\s*\/\s*(\d+)\s*test/i) || text.match(/(\d+)\s*\/\s*(\d+)/i);
    if (testMatch) {
      testCases.passed = parseInt(testMatch[1]);
      testCases.total = parseInt(testMatch[2]);
    }
  }

  const details = {
    code,
    language,
    runtime,
    memory,
    testCases,
    timestamp: new Date().toISOString()
  };

  console.log('LeetCode Tracker: Extracted details - Code length:', code.length, 'Language:', language);
  callback(details);
}

// Main monitoring function using MutationObserver for submit button
// Function to monitor submissions
function monitorSubmissions() {
  console.log('LeetCode Tracker: Starting submission monitoring for submit button');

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
            console.log('LeetCode Tracker: Found submit button by text:', text);
            break;
          }
        }
      } else {
        submitButton = document.querySelector(selector);
      }

      if (submitButton) {
        console.log('LeetCode Tracker: Found submit button with selector:', selector);
        break;
      }
    } catch (e) {
      console.log('LeetCode Tracker: Error with selector:', selector, e);
    }
  }

  // If not found, try to find by text content
  if (!submitButton) {
    const buttons = document.querySelectorAll('button');
    for (const button of buttons) {
      const text = button.textContent.trim().toLowerCase();
      if (text.includes('submit') || text.includes('run code') || text.includes('execute')) {
        submitButton = button;
        console.log('LeetCode Tracker: Found submit button by text content:', text);
        break;
      }
    }
  }

  if (!submitButton) {
    console.log('LeetCode Tracker: Submit button not found, will retry in 2 seconds');
    // Retry after a longer delay
    setTimeout(monitorSubmissions, 2000);
    return;
  }

  console.log('LeetCode Tracker: Submit button found, adding listener');

  // Add click listener to submit button
  submitButton.addEventListener('click', () => {
    console.log('LeetCode Tracker: Submit button clicked, waiting for submission result');

    // Wait for submission result to appear
    waitForSubmissionResult();
  });

  console.log('LeetCode Tracker: Submit button listener attached');
}

// Function to wait for submission result
function waitForSubmissionResult() {
  console.log('LeetCode Tracker: Waiting for submission result');

  let attempts = 0;
  const maxAttempts = 60; // 30 seconds

  const checkForResult = () => {
    attempts++;
    console.log(`LeetCode Tracker: Checking for result (attempt ${attempts})`);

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
        console.log('LeetCode Tracker: Found result element with selector:', selector);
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
      console.log('LeetCode Tracker: Submission result detected');

      // Extract submission data
      setTimeout(() => {
        extractSubmissionData();
      }, 1000); // Wait a bit for data to load

      return;
    }

    if (attempts < maxAttempts) {
      setTimeout(checkForResult, 500);
    } else {
      console.log('LeetCode Tracker: Timeout waiting for submission result');
    }
  };

  checkForResult();
}

// Function to extract submission data
function extractSubmissionData() {
  console.log('LeetCode Tracker: Extracting submission data');

  const problemName = extractProblemName();
  console.log('LeetCode Tracker: Problem name:', problemName);

  // Try to get submission details from the page
  const submissionData = {
    problemName,
    status: 'unknown',
    runtime: 'N/A',
    memory: 'N/A',
    testCases: { passed: 0, total: 0 },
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
    submissionData.testCases.total = parseInt(testMatch[2]);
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

  console.log('LeetCode Tracker: Extracted data:', submissionData);

  // Send to background script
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

// Function to wait for URL to change to submission page
function waitForSubmissionPage(callback) {
  const initialUrl = window.location.href;
  let checkCount = 0;

  const checkUrl = () => {
    checkCount++;
    if (checkCount > 100) { // Stop after 10 seconds
      console.log('LeetCode Tracker: Timeout waiting for submission page');
      return;
    }

    const currentUrl = window.location.href;
    if (currentUrl !== initialUrl && currentUrl.includes('/submissions/')) {
      const match = currentUrl.match(/\/submissions\/(\d+)\//);
      if (match) {
        const submissionId = match[1];
        console.log('LeetCode Tracker: Detected submission page with ID:', submissionId);
        callback(submissionId);
        return;
      }
    }

    setTimeout(checkUrl, 100);
  };

  checkUrl();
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

function waitForElement(selector) {
  return new Promise(resolve => {
    const element = document.querySelector(selector);
    if (element) {
      return resolve(element);
    }

    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector);
      if (element) {
        resolve(element);
        observer.disconnect();
      }
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  });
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

// Start monitoring when on a problem page or test page
if (window.location.pathname.includes('/problems/') ||
    window.location.href.includes('test.html') ||
    window.location.search.includes('leetcodetracker=test')) {
  console.log('LeetCode Tracker: Content script loaded on target page');
  console.log('LeetCode Tracker: URL:', window.location.href);

  // Auto-reset code feature: reset to default code
  resetCode();

  // Hide distracting elements
  hideDistractingElements();

  // Check if we're on a submissions detail page
  console.log('LeetCode Tracker: Checking pathname:', window.location.pathname);
  if (window.location.pathname.includes('/submissions/')) {
    console.log('LeetCode Tracker: On submissions detail page, extracting data directly');
    const match = window.location.pathname.match(/\/submissions\/(\d+)\//);
    if (match) {
      const submissionId = match[1];
      extractFromSubmissionsPage(submissionId, (data) => {
        if (data) {
          chrome.runtime.sendMessage({
            type: 'submissionData',
            data
          });
        }
      });
    }
  } else {
    console.log('LeetCode Tracker: On problem page, monitoring for submissions');
    monitorSubmissions();
  }
} else {
  console.log('LeetCode Tracker: Not on target page, pathname:', window.location.pathname);
}