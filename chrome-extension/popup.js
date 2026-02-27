// popup.js
console.log('Popup: Script loaded');

document.addEventListener('DOMContentLoaded', () => {
  console.log('Popup: DOMContentLoaded fired');
  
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

  console.log('Popup: Elements found:', {
    loginSection: !!loginSection,
    optionsSection: !!optionsSection,
    emailInput: !!emailInput,
    passwordInput: !!passwordInput,
    loginBtn: !!loginBtn,
    registerBtn: !!registerBtn,
    logoutBtn: !!logoutBtn,
    authStatus: !!authStatus,
    userInfo: !!userInfo,
    testCodeInput: !!testCodeInput,
    submitTestCodeBtn: !!submitTestCodeBtn,
    testResult: !!testResult
  });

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
    console.log('Popup: submitTestCode function called with:', testCode);
    try {
      console.log('Popup: Getting token...');
      const token = await getToken();
      const currentUser = await getCurrentUser();
      console.log('Popup: Token retrieved:', token ? 'present' : 'missing');

      if (!token) {
        console.log('Popup: No token found, user not logged in');
        testResult.innerHTML = '<div style="color: red; margin-top: 8px;">Please login first</div>';
        return;
      }

      console.log('Popup: Submitting test code:', testCode);
      const response = await fetch('http://localhost:3000/api/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ testCode }),
      });

      console.log('Popup: Response status:', response.status);
      const data = await response.json();
      console.log('Popup: Test response:', data);

      if (response.ok) {
        const testIdMatch = data.testUrl && data.testUrl.match(/\/test\/(\d+)/);
        const testId = testIdMatch ? Number(testIdMatch[1]) : null;

        if (testId) {
          try {
            const testDetailsResponse = await fetch(`http://localhost:3000/api/tests/${testId}`);
            const testDetailsData = await testDetailsResponse.json();

            if (testDetailsResponse.ok && testDetailsData.test) {
              const navigationData = {
                testId,
                testUrl: data.testUrl,
                mcqQuestions: testDetailsData.test.mcqQuestions || [],
                leetcodeQuestions: testDetailsData.test.leetcodeQuestions || [],
                durationMinutes: Number(testDetailsData.test.duration || 0),
                userEmail: currentUser?.email || '',
                currentMcqIndex: 0,
                currentLeetcodeIndex: -1,
                phase: 'mcq',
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
        console.log('Popup: Opening new tab with URL:', data.testUrl);
        chrome.tabs.create({ url: data.testUrl }, (tab) => {
          console.log('Popup: Tab created:', tab);
          if (chrome.runtime.lastError) {
            console.error('Popup: Error creating tab:', chrome.runtime.lastError);
          }
        });
        
        // Show success message
        testResult.innerHTML = `<div style="color: green; margin-top: 8px;">Test opened successfully! <a href="${data.testUrl}" target="_blank">${data.testUrl}</a></div>`;
      } else {
        console.log('Popup: Error response:', data.error);
        testResult.innerHTML = `<div style="color: red; margin-top: 8px;">Error: ${data.error || 'Failed to get test URL'}</div>`;
      }
    } catch (error) {
      console.error('Popup: Error submitting test code:', error);
      testResult.innerHTML = `<div style="color: red; margin-top: 8px;">Network error: ${error.message}</div>`;
    }
  }

  // Logout function
  function logout() {
    console.log('Popup: Logging out user');
    chrome.storage.local.remove(['token', 'user'], () => {
      console.log('Popup: User data cleared');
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

  console.log('Popup: Attaching submit test code event listener');
  submitTestCodeBtn.addEventListener('click', () => {
    console.log('Popup: Submit test code button clicked');
    const testCode = testCodeInput.value.trim();
    console.log('Popup: Test code value:', testCode);
    if (!testCode) {
      console.log('Popup: No test code entered');
      testResult.innerHTML = '<div style="color: red; margin-top: 8px;">Please enter a test code</div>';
      return;
    }
    console.log('Popup: Calling submitTestCode function');
    submitTestCode(testCode);
  });

  console.log('Popup: Initializing auth check');
  // Initialize
  checkAuth();
});