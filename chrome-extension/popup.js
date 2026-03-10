// popup.js
document.addEventListener('DOMContentLoaded', () => {
  const extensionConfig = globalThis.IAMNEO_EXTENSION_CONFIG || {};
  const SERVER_IP = String(extensionConfig.serverIp || '192.168.1.15');
  const API_PORT = Number(extensionConfig.apiPort || 4300);
  const LEGACY_API_PORTS = (extensionConfig.legacyApiPorts || [3000, 3001]).map((port) => Number(port));
  const DEFAULT_API_BASE_URL = `http://${SERVER_IP}:${API_PORT}`;
  const LEGACY_API_BASE_URLS = new Set(LEGACY_API_PORTS.map((port) => `http://${SERVER_IP}:${port}`));

  const loginSection = document.getElementById('loginSection');
  const optionsSection = document.getElementById('optionsSection');
  const emailInput = document.getElementById('email');
  const passwordInput = document.getElementById('password');
  const loginBtn = document.getElementById('loginBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const authStatus = document.getElementById('authStatus');
  const userEmailDisplay = document.getElementById('userEmail');
  const testCodeInput = document.getElementById('testCode');
  const submitTestCodeBtn = document.getElementById('submitTestCode');
  const testResult = document.getElementById('testResult');

  function isPrivateOrLocalHost(hostName) {
    if (!hostName) {
      return false;
    }

    if (hostName === SERVER_IP || hostName === '127.0.0.1' || hostName === 'localhost') {
      return true;
    }

    if (/^10\./.test(hostName)) {
      return true;
    }

    if (/^192\.168\./.test(hostName)) {
      return true;
    }

    const match172 = hostName.match(/^172\.(\d{1,3})\./);
    if (match172) {
      const secondOctet = Number(match172[1]);
      if (secondOctet >= 16 && secondOctet <= 31) {
        return true;
      }
    }

    return false;
  }

  function getApiBaseFromUrl(url) {
    try {
      const parsedUrl = new URL(url);
      const hostName = parsedUrl.hostname;

      if (!isPrivateOrLocalHost(hostName)) {
        return DEFAULT_API_BASE_URL;
      }

      return `http://${hostName}:${API_PORT}`;
    } catch {
      return DEFAULT_API_BASE_URL;
    }
  }

  function normalizeApiBaseUrl(rawValue) {
    const trimmed = String(rawValue || '').trim();
    if (!trimmed) {
      return '';
    }

    if (LEGACY_API_BASE_URLS.has(trimmed)) {
      return DEFAULT_API_BASE_URL;
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:') {
        return '';
      }

      if (!isPrivateOrLocalHost(parsed.hostname)) {
        return '';
      }

      return `http://${parsed.hostname}:${API_PORT}`;
    } catch {
      return '';
    }
  }

  function resolveApiBaseUrl() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['apiBaseUrl', 'testNavigationData'], (storedResult) => {
        const fromTestUrl = getApiBaseFromUrl(storedResult?.testNavigationData?.testUrl || '');
        const normalizedStoredValue = normalizeApiBaseUrl(storedResult.apiBaseUrl);

        if (fromTestUrl && normalizedStoredValue && fromTestUrl !== normalizedStoredValue) {
          chrome.storage.local.set({ apiBaseUrl: fromTestUrl }, () => {
            resolve(fromTestUrl);
          });
          return;
        }

        if (normalizedStoredValue) {
          if (normalizedStoredValue !== storedResult.apiBaseUrl) {
            chrome.storage.local.set({ apiBaseUrl: normalizedStoredValue }, () => {
              resolve(normalizedStoredValue);
            });
            return;
          }

          resolve(normalizedStoredValue);
          return;
        }

        if (fromTestUrl) {
          chrome.storage.local.set({ apiBaseUrl: fromTestUrl }, () => {
            resolve(fromTestUrl);
          });
          return;
        }

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          const activeUrl = tabs?.[0]?.url || '';
          const apiBaseUrl = getApiBaseFromUrl(activeUrl);

          chrome.storage.local.set({ apiBaseUrl }, () => {
            resolve(apiBaseUrl);
          });
        });
      });
    });
  }

  function buildApiBaseCandidates(preferredApiBaseUrl) {
    const candidates = [];
    const pushCandidate = (value) => {
      const normalized = normalizeApiBaseUrl(value);
      if (!normalized) {
        return;
      }

      if (!candidates.includes(normalized)) {
        candidates.push(normalized);
      }
    };

    pushCandidate(preferredApiBaseUrl);
    pushCandidate(`http://127.0.0.1:${API_PORT}`);
    pushCandidate(`http://localhost:${API_PORT}`);
    pushCandidate(`http://${SERVER_IP}:${API_PORT}`);
    return candidates;
  }

  async function parseResponseJsonSafe(response) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  async function loginWithFallback(email, password, preferredApiBaseUrl) {
    const apiBaseCandidates = buildApiBaseCandidates(preferredApiBaseUrl);
    let lastNetworkError = null;

    for (const apiBaseUrl of apiBaseCandidates) {
      try {
        const response = await fetch(`${apiBaseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email, password }),
        });

        const data = await parseResponseJsonSafe(response);

        if (!response.ok && (response.status === 401 || response.status === 403) && data?.tokenExpired) {
          forceLoginFromExpiredToken('Session expired. Please login again.');
          return { handled: true };
        }

        if (response.ok && data?.token && data?.user) {
          chrome.storage.local.set({
            apiBaseUrl,
            token: data.token,
            user: data.user
          }, () => {
            showStatus('Login successful!');
            showOptions(data.user);
          });

          return { handled: true };
        }

        if (response.status === 400 || response.status === 401 || response.status === 403) {
          return {
            handled: true,
            errorMessage: data?.error || 'Login failed'
          };
        }
      } catch (error) {
        lastNetworkError = error;
      }
    }

    return {
      handled: true,
      errorMessage: lastNetworkError ? 'Network error' : 'Unable to reach authentication server'
    };
  }

  // Check if user is logged in
  function checkAuth() {
    chrome.storage.local.get(['token', 'user'], (result) => {
      if (result.token && result.user) {
        resolveApiBaseUrl().then((apiBaseUrl) => {
          fetch(`${apiBaseUrl}/api/auth/me`, {
            headers: {
              Authorization: `Bearer ${result.token}`
            }
          })
            .then((response) => response.json().then((data) => ({ response, data })))
            .then(({ response, data }) => {
              if (!response.ok) {
                if ((response.status === 401 || response.status === 403) && data?.tokenExpired) {
                  forceLoginFromExpiredToken('Session expired. Please login again.')
                  return
                }

                showLogin()
                return
              }

              showOptions(result.user)
            })
            .catch(() => {
              showOptions(result.user)
            })
        })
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
    userEmailDisplay.textContent = user.email || 'User';
  }

  function showStatus(message, isError = false) {
    authStatus.textContent = message;
    authStatus.className = `status ${isError ? 'error' : 'success'}`;
    setTimeout(() => {
      authStatus.textContent = '';
      authStatus.className = '';
    }, 3000);
  }

  function forceLoginFromExpiredToken(message = 'Session expired. Please login again.') {
    chrome.storage.local.remove(['token', 'user', 'testNavigationData', 'apiBaseUrl'], () => {
      showLogin()
      testResult.innerHTML = ''
      showStatus(message, true)
    })
  }

  function getAuthContext() {
    return new Promise((resolve) => {
      chrome.storage.local.get(['token', 'user'], (result) => {
        resolve({
          token: result.token || '',
          user: result.user || null
        });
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

  function normalizeTestUrlHost(url) {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1') {
        parsedUrl.hostname = SERVER_IP;
      }

      return parsedUrl.toString();
    } catch {
      return String(url || '').replace(/(https?:\/\/)(localhost|127\.0\.0\.1)/i, `$1${SERVER_IP}`);
    }
  }

  // Login function
  async function login(email, password) {
    try {
      const apiBaseUrl = await resolveApiBaseUrl();
      const loginResult = await loginWithFallback(email, password, apiBaseUrl);

      if (loginResult?.errorMessage) {
        showStatus(loginResult.errorMessage, true);
      }
    } catch (error) {
      showStatus('Network error', true);
    }
  }

  // Submit test code function
  async function submitTestCode(testCode) {
    try {
      const { token, user: currentUser } = await getAuthContext();
      const apiBaseUrl = await resolveApiBaseUrl();

      if (!token) {
        testResult.innerHTML = '<div style="color: red; margin-top: 8px;">Please login first</div>';
        return;
      }

      const response = await fetch(`${apiBaseUrl}/api/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ testCode }),
      });

      const data = await response.json();

      if (response.ok) {
        const normalizedTestUrl = normalizeTestUrlHost(data.testUrl);
        const extensionTestUrl = withExtensionAccessMarker(normalizedTestUrl);
        const testIdMatch = normalizedTestUrl && normalizedTestUrl.match(/\/test\/(\d+)/);
        const testId = testIdMatch ? Number(testIdMatch[1]) : null;

        if (testId) {
          try {
            const testDetailsResponse = await fetch(`${apiBaseUrl}/api/tests/${testId}`);
            const testDetailsData = await testDetailsResponse.json();

            if (testDetailsResponse.ok && testDetailsData.test) {
              const navigationData = {
                apiBaseUrl,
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
    chrome.storage.local.remove(['token', 'user', 'testNavigationData', 'apiBaseUrl'], () => {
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