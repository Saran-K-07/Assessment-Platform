// test-server.js - Simple script to test the server endpoints
const fetch = global.fetch || require('node-fetch');

const BASE_URL = 'http://localhost:3000';

// Test data
const testSubmission = {
  status: 'accepted',
  runtime: '12 ms',
  memory: '13.2 MB',
  testCases: { passed: 12, total: 12 },
  problemName: 'Two Sum',
  code: 'class Solution {\n    public int[] twoSum(int[] nums, int target) {\n        // Implementation\n    }\n}',
  language: 'Java',
  timestamp: new Date().toISOString()
};

async function testServer() {
  try {
    console.log('Testing LeetCode Submission Server...\n');

    // Test health check
    console.log('1. Testing health check...');
    const healthResponse = await fetch(`${BASE_URL}/health`);
    const healthData = await healthResponse.json();
    console.log('Health:', healthData);

    // Test POST submission
    console.log('\n2. Testing POST submission...');
    const postResponse = await fetch(`${BASE_URL}/api/submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testSubmission)
    });
    const postData = await postResponse.json();
    console.log('POST Response:', postData);

    // Test GET all submissions
    console.log('\n3. Testing GET all submissions...');
    const getResponse = await fetch(`${BASE_URL}/api/submissions`);
    const getData = await getResponse.json();
    console.log('Total submissions:', getData.total);

    // Test GET specific problem
    console.log('\n4. Testing GET specific problem...');
    const problemResponse = await fetch(`${BASE_URL}/api/submissions/Two Sum`);
    const problemData = await problemResponse.json();
    console.log('Problem submissions:', problemData.total);

    // Test GET stats
    console.log('\n5. Testing GET stats...');
    const statsResponse = await fetch(`${BASE_URL}/api/stats`);
    const statsData = await statsResponse.json();
    console.log('Stats:', statsData);

    console.log('\nAll tests completed successfully!');

  } catch (error) {
    console.error('Test failed:', error.message);
  }
}

// Run test if called directly
if (require.main === module) {
  testServer();
}

module.exports = { testServer };