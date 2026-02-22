// options.js
document.addEventListener('DOMContentLoaded', () => {
  const serverUrlInput = document.getElementById('serverUrl');
  const saveButton = document.getElementById('save');
  const solvedList = document.getElementById('solvedList');

  // Load saved URL
  chrome.storage.sync.get(['serverUrl'], (result) => {
    if (result.serverUrl) {
      serverUrlInput.value = result.serverUrl;
    } else {
      // Set default for development
      serverUrlInput.value = 'http://localhost:3000/api/submissions';
    }
  });

  // Load solved problems
  chrome.storage.local.get(['solvedProblems'], (result) => {
    const solved = result.solvedProblems || [];
    solved.forEach(problem => {
      const li = document.createElement('li');
      li.textContent = problem;
      solvedList.appendChild(li);
    });
  });

  // Save URL
  saveButton.addEventListener('click', () => {
    const url = serverUrlInput.value;
    chrome.storage.sync.set({ serverUrl: url }, () => {
      alert('Saved!');
    });
  });
});