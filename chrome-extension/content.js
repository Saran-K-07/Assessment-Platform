// content.js - Content script for extracting LeetCode submission data

console.log('LeetCode Tracker: Content script loaded');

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

    // Fallback: check entire page for common success/failure text
    const allElements = document.querySelectorAll('*');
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

// Function to extract data directly from submissions detail page
function extractFromSubmissionsPage() {
  console.log('LeetCode Tracker: extractFromSubmissionsPage called');
  // Extract submission ID from URL - updated for new URL pattern
  const urlMatch = window.location.pathname.match(/\/submissions\/(\d+)\//);
  console.log('LeetCode Tracker: URL pathname for matching:', window.location.pathname);
  console.log('LeetCode Tracker: URL match result:', urlMatch);
  if (!urlMatch) {
    console.log('LeetCode Tracker: Could not extract submission ID from URL');
    return;
  }

  const submissionId = urlMatch[1];
  console.log('LeetCode Tracker: Extracted submission ID:', submissionId);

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
        runtime: details.runtimeDisplay,
        memory: details.memoryDisplay,
        testCases: {
          passed: details.totalCorrect,
          total: details.totalTestcases
        },
        problemName,
        code: details.code,
        language: details.lang.verboseName,
        timestamp: new Date(details.timestamp * 1000).toISOString()
      };

      console.log('LeetCode Tracker: Extracted submission data from API');

      // Send to background script
      chrome.runtime.sendMessage({
        type: 'submissionData',
        data: submissionData
      });

      // Store locally if accepted
      if (status === 'accepted' && problemName) {
        chrome.storage.local.get(['solvedProblems'], (result) => {
          const solved = result.solvedProblems || [];
          if (!solved.includes(problemName)) {
            solved.push(problemName);
            chrome.storage.local.set({ solvedProblems: solved });
          }
        });
      }

      console.log('LeetCode Tracker: Data sent successfully from submissions page');
    } else {
      console.log('LeetCode Tracker: No submission details found in API response');
    }
  })
  .catch(error => {
    console.error('LeetCode Tracker: Error fetching submission details:', error);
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

// Main monitoring function using MutationObserver
function monitorSubmissions() {
  console.log('LeetCode Tracker: Starting submission monitoring with MutationObserver');

  let hasDetectedResult = false;

  // Create a MutationObserver to watch for changes in the DOM
  const observer = new MutationObserver(async (mutations) => {
    if (hasDetectedResult) return; // Already processed

    console.log('LeetCode Tracker: DOM changed, checking for submission result...');

    const status = await detectSubmissionResult();
    if (status) {
      hasDetectedResult = true;
      console.log('LeetCode Tracker: Submission result detected:', status);

      observer.disconnect(); // Stop observing

      // Extract problem name
      const problemName = extractProblemName();
      console.log('LeetCode Tracker: Problem name:', problemName);

      // Extract code and send data
      extractCode(async (details) => {
        if (details) {
          const data = {
            status,
            runtime: details.runtime,
            memory: details.memory,
            testCases: details.testCases,
            problemName,
            code: details.code,
            language: details.language,
            timestamp: details.timestamp
          };

          console.log('LeetCode Tracker: Sending data to background script');

          // Send to background script
          chrome.runtime.sendMessage({
            type: 'submissionData',
            data
          });

          // Store locally if accepted
          if (status === 'accepted' && problemName) {
            chrome.storage.local.get(['solvedProblems'], (result) => {
              const solved = result.solvedProblems || [];
              if (!solved.includes(problemName)) {
                solved.push(problemName);
                chrome.storage.local.set({ solvedProblems: solved });
              }
            });
          }

          console.log('LeetCode Tracker: Data extraction and sending completed');
        } else {
          console.log('LeetCode Tracker: Failed to extract submission details');
        }
      });
    }
  });

  // Start observing
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  console.log('LeetCode Tracker: MutationObserver started');

  // Fallback: also check periodically in case MutationObserver misses something
  let checkCount = 0;
  const fallbackInterval = setInterval(async () => {
    if (hasDetectedResult) {
      clearInterval(fallbackInterval);
      return;
    }

    checkCount++;
    if (checkCount > 60) { // Stop after 60 seconds
      clearInterval(fallbackInterval);
      observer.disconnect();
      console.log('LeetCode Tracker: Stopped monitoring after timeout');
      return;
    }

    const status = await detectSubmissionResult();
    if (status) {
      hasDetectedResult = true;
      clearInterval(fallbackInterval);
      observer.disconnect();

      console.log('LeetCode Tracker: Submission result detected via fallback check:', status);

      const problemName = extractProblemName();
      extractCode(async (details) => {
        if (details) {
          const data = {
            status,
            runtime: details.runtime,
            memory: details.memory,
            testCases: details.testCases,
            problemName,
            code: details.code,
            language: details.language,
            timestamp: details.timestamp
          };

          chrome.runtime.sendMessage({
            type: 'submissionData',
            data
          });

          if (status === 'accepted' && problemName) {
            chrome.storage.local.get(['solvedProblems'], (result) => {
              const solved = result.solvedProblems || [];
              if (!solved.includes(problemName)) {
                solved.push(problemName);
                chrome.storage.local.set({ solvedProblems: solved });
              }
            });
          }
        }
      });
    }
  }, 1000);
}

// Start monitoring when on a problem page or test page
if (window.location.pathname.includes('/problems/') ||
    window.location.href.includes('test.html') ||
    window.location.search.includes('leetcodetracker=test')) {
  console.log('LeetCode Tracker: Content script loaded on target page');
  console.log('LeetCode Tracker: URL:', window.location.href);

  // Check if we're on a submissions detail page
  console.log('LeetCode Tracker: Checking pathname:', window.location.pathname);
  if (window.location.pathname.includes('/submissions/')) {
    console.log('LeetCode Tracker: On submissions detail page, extracting data directly');
    extractFromSubmissionsPage();
  } else {
    console.log('LeetCode Tracker: On problem page, monitoring for submissions');
    monitorSubmissions();
  }
} else {
  console.log('LeetCode Tracker: Not on target page, pathname:', window.location.pathname);
}