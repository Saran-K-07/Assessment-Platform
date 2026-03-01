// popup.js
document.addEventListener('DOMContentLoaded', () => {
  const loginSection = document.getElementById('loginSection');
  const optionsSection = document.getElementById('optionsSection');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const loginBtn = document.getElementById('loginBtn');
  const registerBtn = document.getElementById('registerBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const authStatus = document.getElementById('authStatus');
  const userInfo = document.getElementById('userInfo');
  const testCodeInput = document.getElementById('testCode');
  const submitTestCodeBtn = document.getElementById('submitTestCode');
  const testResult = document.getElementById('testResult');

  // Check if user is logged in
  function checkAuth() {
    chrome.storage.local.get(['token', 'user'], (result) => {
      if (result.token && result.user) {
        showOptions(result.user);
      } else {
        showLogin();
      }
    });
  }

  function showLogin() {
    loginSection.classList.remove('hidden');
    optionsSection.classList.add('hidden');
  }

  function showOptions(user) {
    loginSection.classList.add('hidden');
    optionsSection.classList.remove('hidden');
    userInfo.innerHTML = `<strong>${user.email}</strong><br>${user.department || 'No department'}`;
  }

  function showStatus(message, isError = false) {
    authStatus.textContent = message;
    authStatus.className = isError ? 'error' : 'status';
    setTimeout(() => {
      authStatus.textContent = '';
    }, 3000);
  }

  function getToken() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['token'], (result) => {
        resolve(result.token || '');
      });
    });
  }

  function getCurrentUser() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['user'], (result) => {
        resolve(result.user || null);
      });
    });
  }

  function withExtensionAccessMarker(url) {
    try {
      const parsedUrl = new URL(url);
      parsedUrl.searchParams.set('source', 'extension');
      return parsedUrl.toString();
    } catch {
      const separator = url.includes('?') ? '&' : '?';
      return `${url}${separator}source=extension`;
    }
  }

  // Login function
  async function login(email, password) {
    try {
      const response = await fetch('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        // Store token and user info
        chrome.storage.local.set({
          token: data.token,
          user: data.user
        }, () => {
          showStatus('Login successful!');
          showOptions(data.user);
        });
      } else {
        showStatus(data.error || 'Login failed', true);
      }
    } catch (error) {
      showStatus('Network error', true);
    }
  }

  // Register function
  async function register(email, password) {
    try {
      const response = await fetch('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (response.ok) {
        showStatus('Registration successful! Please login.');
      } else {
        showStatus(data.error || 'Registration failed', true);
      }
    } catch (error) {
      showStatus('Network error', true);
    }
  }

  // Submit test code function
  async function submitTestCode(testCode) {
    try {
      const token = await getToken();
      const currentUser = await getCurrentUser();

      if (!token) {
        testResult.innerHTML = '<div style="color: red; margin-top: 8px;">Please login first</div>';
        return;
      }

      const response = await fetch('http://localhost:3000/api/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ testCode }),
      });

      const data = await response.json();

      if (response.ok) {
        const extensionTestUrl = withExtensionAccessMarker(data.testUrl);
        const testIdMatch = data.testUrl && data.testUrl.match(/\/test\/(\d+)/);
        const testId = testIdMatch ? Number(testIdMatch[1]) : null;

        if (testId) {
          try {
            const testDetailsResponse = await fetch(`http://localhost:3000/api/tests/${testId}`);
            const testDetailsData = await testDetailsResponse.json();

            if (testDetailsResponse.ok && testDetailsData.test) {
              const navigationData = {
                testId,
                testUrl: extensionTestUrl,
                testCode,
                isTestSessionActive: true,
                configuration: testDetailsData.test.configuration || {},
                mcqQuestions: testDetailsData.test.mcqQuestions || [],
                leetcodeQuestions: testDetailsData.test.leetcodeQuestions || [],
                durationMinutes: Number(testDetailsData.test.duration || 0),
                userEmail: currentUser?.email || '',
                currentMcqIndex: 0,
                currentLeetcodeIndex: -1,
                mcqAnswers: {},
                leetcodeSubmissionResponses: {},
                phase: 'mcq',
                appSwitchViolationCount: 0,
                lastAppSwitchViolationAt: 0,
                startedAt: new Date().toISOString()
              };

              chrome.storage.local.set({
                testNavigationData: navigationData
              });
            }
          } catch (navigationError) {
            console.error('Popup: Failed to preload navigation data:', navigationError);
          }
        }

        // Open the test URL in a new tab using Chrome API
        chrome.tabs.create({ url: extensionTestUrl }, (tab) => {
          if (chrome.runtime.lastError) {
            console.error('Popup: Error creating tab:', chrome.runtime.lastError);
            return;
          }

          if (tab && tab.id) {
            chrome.storage.local.get(['testNavigationData'], (storageResult) => {
              const navigationData = storageResult.testNavigationData;
              if (!navigationData || navigationData.testId !== testId) {
                return;
              }

              chrome.storage.local.set({
                testNavigationData: {
                  ...navigationData,
                  activeTabId: tab.id,
                  updatedAt: new Date().toISOString()
                }
              }, () => {
                chrome.runtime.sendMessage({ type: 'enforceStrictTabLock' }, () => {
                  // Ignore runtime errors when background context is unavailable.
                });
              });
            });
          }
        });
        
        // Show success message
        testResult.innerHTML = `<div style="color: green; margin-top: 8px;">Test opened successfully! <a href="${extensionTestUrl}" target="_blank">${extensionTestUrl}</a></div>`;
      } else {
        testResult.innerHTML = `<div style="color: red; margin-top: 8px;">Error: ${data.error || 'Failed to get test URL'}</div>`;
      }
    } catch (error) {
      console.error('Popup: Error submitting test code:', error);
      testResult.innerHTML = `<div style="color: red; margin-top: 8px;">Network error: ${error.message}</div>`;
    }
  }

  // Logout function
  function logout() {
    chrome.storage.local.remove(['token', 'user', 'testNavigationData'], () => {
      showLogin();
      showStatus('Logged out successfully');
    });
  }

  // Event listeners
  loginBtn.addEventListener('click', () => {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    
    if (!email || !password) {
      showStatus('Please enter email and password', true);
      return;
    }

    login(email, password);
  });

  registerBtn.addEventListener('click', () => {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    
    if (!email || !password) {
      showStatus('Please enter email and password', true);
      return;
    }

    if (password.length < 6) {
      showStatus('Password must be at least 6 characters', true);
      return;
    }

    register(email, password);
  });

  logoutBtn.addEventListener('click', logout);

  submitTestCodeBtn.addEventListener('click', () => {
    const testCode = testCodeInput.value.trim();
    if (!testCode) {
      testResult.innerHTML = '<div style="color: red; margin-top: 8px;">Please enter a test code</div>';
      return;
    }
    submitTestCode(testCode);
  });

  // Initialize
  checkAuth();
});