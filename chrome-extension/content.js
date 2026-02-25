// content.js - Content script for extracting LeetCode submission data

console.log('LeetCode Tracker: Content script loaded');

// Inject question navigation sidebar
function injectQuestionSidebar() {
  // Check if sidebar already exists
  if (document.getElementById('question-sidebar')) return;
  
  // Create sidebar container
  const sidebar = document.createElement('div');
  sidebar.id = 'question-sidebar';
  
  const isLeetCode = window.location.hostname === 'leetcode.com' || 
                     (window.location.protocol === 'file:' && window.location.pathname.includes('test.html'));
  
  if (isLeetCode) {
    // On LeetCode, show horizontal navigation bar at top
    const currentQuestionId = localStorage.getItem('currentQuestionId') || '6';
    const questionType = localStorage.getItem('questionType') || 'coding';
    
    sidebar.innerHTML = `
      <div style="
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        height: 100%;
      ">
        <div style="display: flex; align-items: center; gap: 15px;">
          <h3 id="sidebar-title" style="margin: 0; color: white; font-size: 16px; font-weight: bold;">Question ${currentQuestionId}</h3>
          <button id="back-to-mcq" style="
            padding: 8px 15px;
            background: #4CAF50;
            color: white;
            border: none;
            border-radius: 5px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background-color 0.2s;
          ">Back to MCQ</button>
        </div>
        <div style="display: flex; gap: 10px;">
          <button id="prev-question" style="
            padding: 8px 15px;
            background: #2196F3;
            color: white;
            border: none;
            border-radius: 5px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background-color 0.2s;
          ">Previous</button>
          <button id="next-question" style="
            padding: 8px 15px;
            background: #FF9800;
            color: white;
            border: none;
            border-radius: 5px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background-color 0.2s;
          ">Next</button>
        </div>
      </div>
    `;
  } else {
    // On other sites, show full navigation sidebar
    sidebar.innerHTML = `
      <div id="sidebar-header" style="
        padding: 15px;
        border-bottom: 1px solid #ddd;
        display: flex;
        justify-content: space-between;
        align-items: center;
        cursor: move;
      ">
        <h3 id="sidebar-title" style="margin: 0;">MCQ Questions</h3>
        <button id="sidebar-toggle" style="
          background: none;
          border: none;
          font-size: 18px;
          cursor: pointer;
          padding: 5px;
        ">◀</button>
      </div>
      <div id="sidebar-content" style="padding: 15px;">
        <div style="margin-bottom: 20px;">
          <h4 style="margin: 0 0 10px 0;">MCQ Questions</h4>
          <div id="mcq-buttons" style="
            display: grid;
            grid-template-columns: repeat(5, 1fr);
            gap: 5px;
          "></div>
        </div>
        <div>
          <h4 style="margin: 0 0 10px 0;">Coding Questions</h4>
          <div id="coding-buttons" style="
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 5px;
          "></div>
        </div>
      </div>
    `;
  }

  // Styling
  if (isLeetCode) {
    // Top-positioned sidebar for LeetCode (at the very top)
    sidebar.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 60px;
      background-color: #2c3e50;
      color: white;
      border-bottom: 2px solid #34495e;
      z-index: 2147483647;
      font-family: Arial, sans-serif;
      display: flex;
      align-items: center;
      padding: 0 20px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    `;

    // Push LeetCode's content down to make room for the navbar
    const body = document.body;
    const mainContent = document.querySelector('main') || document.querySelector('.main-content') || document.querySelector('#main') || body;
    
    if (mainContent && mainContent !== sidebar) {
      mainContent.style.marginTop = '60px';
      mainContent.style.paddingTop = '20px';
    }
  } else {
    // Left-positioned sidebar for other sites
    sidebar.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      width: 250px;
      height: 100vh;
      background-color: #2c3e50;
      color: white;
      border-right: 1px solid #34495e;
      z-index: 10000;
      font-family: Arial, sans-serif;
      transition: width 0.3s ease;
      overflow: hidden;
    `;
  }

  // Make it draggable (only for left-positioned sidebar)
  let isDragging = false;
  let startX, startY, startLeft, startTop;

  if (!isLeetCode) {
    const header = sidebar.querySelector('#sidebar-header');
    header.addEventListener('mousedown', (e) => {
      if (e.target.id === 'sidebar-header' || e.target.tagName === 'H3') {
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        startLeft = sidebar.offsetLeft;
        startTop = sidebar.offsetTop;
        sidebar.style.cursor = 'grabbing';
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (isDragging) {
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        sidebar.style.left = (startLeft + dx) + 'px';
        sidebar.style.top = (startTop + dy) + 'px';
      }
    });

    document.addEventListener('mouseup', () => {
      isDragging = false;
      sidebar.style.cursor = 'default';
    });
  }

  // Toggle minimize/maximize (only for left-positioned sidebar)
  const toggleBtn = sidebar.querySelector('#sidebar-toggle');
  const content = sidebar.querySelector('#sidebar-content');
  const title = sidebar.querySelector('#sidebar-title');

  if (toggleBtn && !isLeetCode) {
    toggleBtn.addEventListener('click', () => {
      const isMinimized = sidebar.style.width === '60px';
      if (isMinimized) {
        sidebar.style.width = '250px';
        content.style.display = 'block';
        title.style.display = 'block';
        toggleBtn.textContent = '◀';
      } else {
        sidebar.style.width = '60px';
        content.style.display = 'none';
        title.style.display = 'none';
        toggleBtn.textContent = '▶';
      }
    });
  }

  // LeetCode-specific navigation buttons
  if (isLeetCode) {
    const backToMcqBtn = sidebar.querySelector('#back-to-mcq');
    const prevBtn = sidebar.querySelector('#prev-question');
    const nextBtn = sidebar.querySelector('#next-question');
    
    // Add hover effects
    if (backToMcqBtn) {
      backToMcqBtn.addEventListener('mouseover', () => backToMcqBtn.style.backgroundColor = '#45a049');
      backToMcqBtn.addEventListener('mouseout', () => backToMcqBtn.style.backgroundColor = '#4CAF50');
    }
    
    if (prevBtn) {
      prevBtn.addEventListener('mouseover', () => prevBtn.style.backgroundColor = '#1976D2');
      prevBtn.addEventListener('mouseout', () => prevBtn.style.backgroundColor = '#2196F3');
    }
    
    if (nextBtn) {
      nextBtn.addEventListener('mouseover', () => nextBtn.style.backgroundColor = '#F57C00');
      nextBtn.addEventListener('mouseout', () => nextBtn.style.backgroundColor = '#FF9800');
    }
    
    if (backToMcqBtn) {
      backToMcqBtn.addEventListener('click', () => {
        const testUrl = localStorage.getItem('testUrl') || 'http://localhost:5175';
        // Remove any query parameters to go to the main test page
        const url = new URL(testUrl);
        url.search = '';
        window.location.href = url.toString();
      });
    }
    
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        const currentId = parseInt(localStorage.getItem('currentQuestionId') || '6');
        const prevId = Math.max(1, currentId - 1);
        navigateToQuestion(prevId);
      });
    }
    
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const currentId = parseInt(localStorage.getItem('currentQuestionId') || '6');
        const nextId = Math.min(7, currentId + 1);
        navigateToQuestion(nextId);
      });
    }
  }

  // Inject sidebar
  document.body.appendChild(sidebar);

  console.log('Question sidebar injected, isLeetCode:', isLeetCode, 'sidebar:', sidebar);
}

// Update sidebar with current state
function updateSidebar(phase, currentIndex, answers, markedForReview) {
  const sidebar = document.getElementById('question-sidebar');
  if (!sidebar) return;
  
  // Skip updating on LeetCode pages (sidebar is static there)
  if (window.location.hostname === 'leetcode.com' || 
      (window.location.protocol === 'file:' && window.location.pathname.includes('test.html'))) return;

  // Convert markedForReview array back to Set for easier checking
  const markedSet = new Set(markedForReview);

  const title = sidebar.querySelector('#sidebar-title');
  const mcqButtons = sidebar.querySelector('#mcq-buttons');
  const codingButtons = sidebar.querySelector('#coding-buttons');

  if (title) title.textContent = phase === 'mcq' ? 'MCQ Questions' : 'Coding Questions';

  // Update MCQ buttons
  if (mcqButtons) {
    mcqButtons.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const button = document.createElement('button');
      button.textContent = i + 1;
      button.style.cssText = `
        padding: 8px;
        background: ${phase === 'mcq' && i === currentIndex ? '#2196F3' :
                     answers[i + 1] ? '#4CAF50' :
                     markedSet.has(i + 1) ? '#FF9800' : '#ccc'};
        color: white;
        border: none;
        border-radius: 3px;
        font-size: 14px;
        font-weight: bold;
        cursor: pointer;
      `;
      button.onclick = () => navigateToQuestion(i + 1);
      mcqButtons.appendChild(button);
    }
  }

  // Update coding buttons
  if (codingButtons) {
    codingButtons.innerHTML = '';
    for (let i = 0; i < 2; i++) {
      const button = document.createElement('button');
      button.textContent = i + 6;  // Show question IDs 6, 7 for coding questions
      button.style.cssText = `
        padding: 8px;
        background: ${phase === 'coding' && i === currentIndex ? '#2196F3' :
                     answers[i + 6] ? '#4CAF50' :
                     markedSet.has(i + 6) ? '#FF9800' : '#ccc'};
        color: white;
        border: none;
        border-radius: 3px;
        font-size: 14px;
        font-weight: bold;
        cursor: pointer;
      `;
      button.onclick = () => navigateToQuestion(i + 6);
      codingButtons.appendChild(button);
    }
  }
}

// Navigate to question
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
    } else if (questionId >= 6 && questionId <= 7) {
      // Coding question - navigate to that LeetCode problem
      // We need to get the URL for this question
      // For now, we'll construct it based on the question ID
      let leetCodeUrl = '';
      if (questionId === 6) {
        leetCodeUrl = 'https://leetcode.com/problems/two-sum/';
      } else if (questionId === 7) {
        leetCodeUrl = 'https://leetcode.com/problems/reverse-string/';
      }
      
      if (leetCodeUrl) {
        // Update stored question info
        localStorage.setItem('currentQuestionId', questionId.toString());
        localStorage.setItem('currentQuestionUrl', leetCodeUrl);
        localStorage.setItem('questionType', 'coding');
        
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
  if (event.data.type === 'updateSidebar') {
    updateSidebar(event.data.phase, event.data.currentIndex, event.data.answers, event.data.markedForReview);
  }
});

// Call injectQuestionSidebar on page load
injectQuestionSidebar();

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
function monitorSubmissions() {
  console.log('LeetCode Tracker: Starting submission monitoring for submit button');

  // Find the submit button
  const submitButtonSelectors = [
    'button[data-e2e-locator="console-submit-button"]',
    'button[data-cy="submit-code-btn"]',
    'button[data-e2e="code-submit-button"]',
    '.submit__2ISl',
    'button.submit'
  ];

  let submitButton = null;
  for (const selector of submitButtonSelectors) {
    submitButton = document.querySelector(selector);
    if (submitButton) {
      console.log('LeetCode Tracker: Found submit button with selector:', selector);
      break;
    }
  }

  // If not found, try to find by text content
  if (!submitButton) {
    const buttons = document.querySelectorAll('button');
    for (const button of buttons) {
      if (button.textContent.trim().toLowerCase().includes('submit')) {
        submitButton = button;
        console.log('LeetCode Tracker: Found submit button by text');
        break;
      }
    }
  }

  if (!submitButton) {
    console.log('LeetCode Tracker: Submit button not found, will retry');
    // Retry after a short delay
    setTimeout(monitorSubmissions, 1000);
    return;
  }

  // Add click listener to submit button
  submitButton.addEventListener('click', () => {
    console.log('LeetCode Tracker: Submit button clicked, waiting for URL change');

    // Wait for URL to change to submission page
    waitForSubmissionPage((submissionId) => {
      console.log('LeetCode Tracker: URL changed to submission page, extracting data');

      // Extract problem name
      const problemName = extractProblemName();
      console.log('LeetCode Tracker: Problem name:', problemName);

      // Extract code and submission details
      extractFromSubmissionsPage(submissionId, (data) => {
        if (data) {
          console.log('LeetCode Tracker: Sending submission data');

          // Send to background script
          chrome.runtime.sendMessage({
            type: 'submissionData',
            data
          });

          // Store locally if accepted
          if (data.status === 'accepted' && problemName) {
            chrome.storage.local.get(['solvedProblems'], (result) => {
              const solved = result.solvedProblems || [];
              if (!solved.includes(problemName)) {
                solved.push(problemName);
                chrome.storage.local.set({ solvedProblems: solved });
              }
            });
          }
        } else {
          console.log('LeetCode Tracker: Failed to extract submission data');
        }
      });
    });
  });

  console.log('LeetCode Tracker: Submit button listener attached');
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