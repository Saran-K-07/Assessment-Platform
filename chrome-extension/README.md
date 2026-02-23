# LeetCode Submission Tracker

A Chrome extension that tracks your LeetCode submissions, extracts data using LeetCode's GraphQL API (inspired by LeetCode Tracker Extension), and sends it to your hosted server.

## Features

- Automatically detects successful submissions on LeetCode problem pages
- Extracts submission data using LeetCode's official GraphQL API: user code, runtime, memory usage, test cases passed, language
- Sends data to a configurable server endpoint
- **Shows desktop notifications** for sending status (success/failure)
- Tracks solved problems locally
- Options page to configure server URL and view solved problems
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
- ✅ Data sent to background (check for "Sending data to background script")
- ✅ Background receives message (check background console)
- ✅ Fetch request made (check for "Sending data to server")
- ✅ Server receives data (check server logs)
- ✅ Notification shown (check desktop notifications)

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

The extension sends a JSON POST request with the following structure:

```json
{
  "status": "accepted",
  "runtime": "12 ms",
  "memory": "13.2 MB",
  "testCases": {
    "passed": 12,
    "total": 12
  },
  "problemName": "Two Sum",
  "code": "class Solution { ... }",
  "language": "Python3",
  "timestamp": "2023-10-01T12:00:00.000Z"
}
```

## Permissions

- `storage`: To store solved problems and server URL
- `activeTab`: To access the current tab
- `https://leetcode.com/*`: To interact with LeetCode pages and API

## Chrome Extension Configuration

In the Chrome extension options, set the server URL to your deployed server endpoint, for example:
```
https://your-server.com/api/submissions
```

For local development:
```
http://localhost:3000/api/submissions
```

## Backend Server

A companion Node.js Express server is available in the `../server` directory to receive and store the submission data. See the server's README for setup instructions.

The server provides additional endpoints to retrieve stored data and statistics.