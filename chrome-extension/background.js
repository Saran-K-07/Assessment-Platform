// background.js
console.log('LeetCode Tracker: Background script loaded');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('LeetCode Tracker: Received message:', message.type);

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
  
  if (message.type === 'submissionData') {
    const data = message.data;
    console.log('LeetCode Tracker: Processing submission data for:', data.problemName);
    // Get server URL from storage
    chrome.storage.sync.get(['serverUrl'], (result) => {
      const serverUrl = result.serverUrl || 'http://localhost:3000/api/submissions';
      
      // Show sending notification
      chrome.notifications.create('sending', {
        type: 'basic',
        iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJDMTMuMSAyIDE0IDIuOSAxNCA0VjE2QzE0IDE3LjEgMTMuMSAxOCA5LjkgMTlIMTQuMUMxNS4xIDE5IDE2IDE4LjEgMTYgMTdWNFoiIGZpbGw9IiM2MzY2RjEiLz4KPHBhdGggZD0iTTkgMTJIMTU2IiBzdHJva2U9IiM2MzY2RjEiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+Cjwvc3ZnPgo=',
        title: 'Sending to Server',
        message: `Sending ${data.problemName} solution...`
      });
      
      // Send to server
      console.log('LeetCode Tracker: Sending data to server:', serverUrl);
      
      // Get auth token
      chrome.storage.local.get(['token'], (result) => {
        const headers = {
          'Content-Type': 'application/json'
        };
        
        if (result.token) {
          headers['Authorization'] = `Bearer ${result.token}`;
        }
        
        fetch(serverUrl, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(data)
        })
        .then(response => {
          if (response.ok) {
            return response.json();
          } else if (response.status === 401) {
            throw new Error('Authentication required. Please login in extension options.');
          } else {
            throw new Error(`Server error: ${response.status}`);
          }
        })
        .then(result => {
          console.log('Data sent successfully', result);
          // Clear sending notification and show success
          chrome.notifications.clear('sending');
          chrome.notifications.create('success', {
            type: 'basic',
            iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEwIDE1TDYuNSAxMS41TDEwIDE1TDIxIDQiIHN0cm9rZT0iIzEwQjk4MSIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPHBhdGggZD0iTTIxIDlWMjBIM0E5VjkiIHN0cm9rZT0iIzEwQjk4MSIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPC9zdmc+Cg==',
            title: 'Success!',
            message: `${data.problemName} solution sent to server successfully!`
          });
        })
        .catch(error => {
          console.error('Error sending data', error);
          // Clear sending notification and show error
          chrome.notifications.clear('sending');
          chrome.notifications.create('error', {
            type: 'basic',
            iconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEyIDJDMTMuMSAyIDE0IDIuOSAxNCA0VjE2QzE0IDE3LjEgMTMuMSAxOCA5LjkgMTlIMTQuMUMxNS4xIDE5IDE2IDE4LjEgMTYgMTdWNFoiIGZpbGw9IiNFNzQzNDkiLz4KPHBhdGggZD0iTTkgMTJIMTU2IiBzdHJva2U9IiNFNzQzNDkiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+Cjwvc3ZnPgo=',
            title: 'Failed to Send',
            message: error.message || `Failed to send ${data.problemName} solution. Check server connection and login status.`
          });
        });
      });
    });
  }
});