# LeetCode Submission Tracker

A Chrome extension that tracks your LeetCode submissions, extracts data using LeetCode's GraphQL API (inspired by LeetCode Tracker Extension), and sends it to your hosted server.

## Features

- Automatically detects successful submissions on LeetCode problem pages
- Extracts submission data using LeetCode's official GraphQL API: user code, runtime, memory usage, test cases passed, language
- Stores latest coding submission in the local test session
- Tracks solved problems locally
- Popup-based test-code flow to start test sessions
- Test-level security controls from Add Test configuration:
   - Restrict tab switching
   - Prevent copy and paste
   - Require full screen mode
   - Auto-close non-test tabs during test
   - Application switch warnings and auto-submit threshold
- **Blocks distracting advertisements** on LeetCode pages for a cleaner coding experience
- **Hides discussion footer elements** (like/dislike buttons, comment counts, online users) to reduce distractions
- **Hides "Solved" status indicators** to maintain focus on problem-solving

## Data Fetching Concepts Used

Based on the LeetCode Tracker Extension's approach:
- Uses LeetCode's GraphQL API for reliable data extraction
- Includes authentication via cookies for API access
- Handles rate limiting and error responses
- Extracts submission details including code, runtime, memory, and test case statistics

## Installation

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode" in the top right
4. Click "Load unpacked" and select the `chrome-extension` folder
5. The extension is now installed

## Configuration

Update `chrome-extension/config.js` to change extension network settings without editing runtime scripts.

- `serverIp`: backend/frontend host IP used by extension
- `apiPort`: backend API port
- `legacyApiPorts`: legacy backend ports redirected to `apiPort`
- `frontendPort`: frontend/test page port reference

## Testing the Extension

### Test Page
A test HTML file is included to verify the extension is working:

1. Open `test.html` in Chrome (drag it into the browser or use `file://` URL)
2. The page includes a sample advertisement element, discussion footer, and "Solved" status indicator that should be automatically hidden by the extension
3. Open Chrome DevTools (F12)
4. Click the "Test Success" or "Test Failure" buttons
5. Check the console for "LeetCode Tracker:" messages
6. Check for desktop notifications
7. Verify that the advertisement section, discussion footer (like/dislike buttons, comment count, online users), and "Solved" status indicator are hidden (display: none)

### Manual Testing Steps

1. **Reload the extension** in `chrome://extensions/`
2. **Open Chrome DevTools** on a LeetCode problem page
3. **Check Console tab** for extension messages
4. **Submit a solution** and watch for:
   - Console logs showing detection
   - Desktop notifications
   - Server logs showing received data

### Debugging Checklist

- ✅ Extension reloaded in Chrome
- ✅ Content script loads (check console for "Content script loaded")
- ✅ MutationObserver starts (check for "MutationObserver started")
- ✅ DOM changes detected (check for "DOM changed" messages)
- ✅ Submission result found (check for "Submission result detected")
- ✅ Local session updated with latest submission data
- ✅ End button submits answers to backend

## Troubleshooting

### Extension Not Working

1. **Check console logs:**
   - Open Chrome DevTools on the LeetCode page
   - Look for "LeetCode Tracker:" messages
   - This will show if the extension is detecting submissions

2. **Reload extension:**
   - Changes require reloading the extension in `chrome://extensions/`

3. **Check permissions:**
   - Ensure the extension has "notifications" permission
   - Make sure you're logged into LeetCode

4. **Server connection:**
   - Verify the server is running
   - Check the configured server URL in options
   - Look for CORS errors in DevTools

### Common Issues

- **No notifications:** Check if Chrome notifications are enabled for the extension
- **Server not receiving data:** Check network tab in DevTools for failed requests
- **Detection not working:** LeetCode UI may have changed - check console logs for debugging info

## Data Format

At end-of-test, the extension sends a payload like:

```json
{
   "answers": {
      "mcqAnswers": {
         "0": [1],
         "1": [0, 2]
      },
      "latestLeetcodeSubmission": {
         "problemName": "Two Sum",
         "status": "accepted"
      }
  },
   "submittedBy": {
      "email": "user@example.com"
   },
   "startedAt": "2026-03-01T10:00:00.000Z",
   "submittedAt": "2026-03-01T10:45:00.000Z"
}
```

## Permissions

- `storage`: To store solved problems and server URL
- `activeTab`: To access the current tab
- `https://leetcode.com/*`: To interact with LeetCode pages and API

## Chrome Extension Configuration

For local development backend:

- `POST http://192.168.1.15:3000/api/test`
- `GET  http://192.168.1.15:3000/api/tests/:id`
- `POST http://192.168.1.15:3000/api/tests/:id/submit`

## Test Configuration Behavior

When a test is started using test code, the extension enforces the selected configuration for that test:

- `restrictTabSwitching`: restricts navigation to allowed test URLs (MCQ and configured LeetCode URLs)
- `closeNonTestTabs`: closes tabs that are not part of the active test allowlist
- `preventCopyPaste`: blocks copy, cut, paste, context menu, and common keyboard shortcuts
- `requireFullScreen`: requires the candidate to remain in fullscreen during the attempt
- `trackApplicationSwitch`: tracks switching out of Chrome and counts violations
- `appSwitchWarningLimit`: number of warnings shown before penalty trigger
- `appSwitchAutoSubmitCount`: violation count at which test is auto-submitted

## Backend Server

A companion Node.js Express server is available in `../server`.
It stores end-of-test submissions in SQLite (`data.db`).