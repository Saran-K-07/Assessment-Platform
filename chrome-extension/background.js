// background.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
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
    return;
  }
});