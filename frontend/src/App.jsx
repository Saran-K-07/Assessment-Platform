import { useEffect, useState } from 'react'

const serverApiPort = Number(__IAMNEO_SERVER_API_PORT__ || 4300)

const protectedRoutes = ['/dashboard', '/test/add', '/test/manage', '/user/add', '/user/manage']
const publicStandaloneRoutes = ['/download']

const createOption = () => ({ text: '', isCorrect: false, partialMarks: '' })
const createMcqQuestion = () => ({
  question: '',
  options: [createOption(), createOption(), createOption(), createOption()],
  useGeneralScoring: true,
  rightMarks: 1,
  negativeMarks: 0
})
const createLeetcodeQuestion = () => ({ url: '', maxMarks: '', maxTestcases: '' })
const allowedUserRoles = ['admin', 'teacher', 'student']
const normalizeUserRole = (role) => (allowedUserRoles.includes(role) ? role : 'student')
const getUserRole = (user) => normalizeUserRole(user?.role)
const isStudentUser = (user) => getUserRole(user) === 'student'
const isXlsFileName = (name) => String(name || '').trim().toLowerCase().endsWith('.xls')
const createTestConfiguration = () => ({
  restrictTabSwitching: false,
  preventCopyPaste: false,
  requireFullScreen: false,
  closeNonTestTabs: true,
  trackApplicationSwitch: true,
  appSwitchWarningLimit: 3,
  appSwitchAutoSubmitCount: 4
})

const getTestIdFromPath = (path) => {
  const match = path.match(/^\/test\/(\d+)$/)
  if (!match) {
    return null
  }

  return Number(match[1])
}

const hasExtensionAccessMarker = () => {
  try {
    const params = new URLSearchParams(window.location.search)
    return params.get('source') === 'extension'
  } catch {
    return false
  }
}

function App() {
  const [currentPath, setCurrentPath] = useState(window.location.pathname)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [user, setUser] = useState(null)
  const [addTestLoading, setAddTestLoading] = useState(false)
  const [addTestError, setAddTestError] = useState('')
  const [addTestSuccess, setAddTestSuccess] = useState('')
  const [bulkTestFile, setBulkTestFile] = useState(null)
  const [bulkTestLoading, setBulkTestLoading] = useState(false)
  const [bulkTestTemplateLoading, setBulkTestTemplateLoading] = useState(false)
  const [bulkTestError, setBulkTestError] = useState('')
  const [bulkTestSuccess, setBulkTestSuccess] = useState('')
  const [testTitle, setTestTitle] = useState('')
  const [testCode, setTestCode] = useState('')
  const [testDuration, setTestDuration] = useState('')
  const [testAttemptCount, setTestAttemptCount] = useState('1')
  const [mcqEnabled, setMcqEnabled] = useState(false)
  const [mcqQuestions, setMcqQuestions] = useState([createMcqQuestion()])
  const [mcqGeneralRightMarks, setMcqGeneralRightMarks] = useState('1')
  const [mcqGeneralNegativeMarks, setMcqGeneralNegativeMarks] = useState('0')
  const [leetcodeEnabled, setLeetcodeEnabled] = useState(false)
  const [leetcodeQuestions, setLeetcodeQuestions] = useState([createLeetcodeQuestion()])
  const [testConfiguration, setTestConfiguration] = useState(createTestConfiguration())
  const [publicTest, setPublicTest] = useState(null)
  const [publicTestLoading, setPublicTestLoading] = useState(false)
  const [publicTestError, setPublicTestError] = useState('')
  const [publicMcqAnswers, setPublicMcqAnswers] = useState({})
  const [managedTests, setManagedTests] = useState([])
  const [manageLoading, setManageLoading] = useState(false)
  const [manageError, setManageError] = useState('')
  const [manageSuccess, setManageSuccess] = useState('')
  const [editingManagedTestId, setEditingManagedTestId] = useState(null)
  const [submissionTestId, setSubmissionTestId] = useState(null)
  const [submissionTestTitle, setSubmissionTestTitle] = useState('')
  const [managedSubmissions, setManagedSubmissions] = useState([])
  const [submissionsLoading, setSubmissionsLoading] = useState(false)
  const [submissionsError, setSubmissionsError] = useState('')
  const [selectedSubmissionId, setSelectedSubmissionId] = useState(null)
  const [addUserEmail, setAddUserEmail] = useState('')
  const [addUserPassword, setAddUserPassword] = useState('')
  const [addUserDepartment, setAddUserDepartment] = useState('')
  const [addUserBatch, setAddUserBatch] = useState('')
  const [addUserGroupName, setAddUserGroupName] = useState('')
  const [addUserRole, setAddUserRole] = useState('student')
  const [addUserLoading, setAddUserLoading] = useState(false)
  const [addUserError, setAddUserError] = useState('')
  const [addUserSuccess, setAddUserSuccess] = useState('')
  const [bulkUserFile, setBulkUserFile] = useState(null)
  const [bulkUserLoading, setBulkUserLoading] = useState(false)
  const [bulkUserTemplateLoading, setBulkUserTemplateLoading] = useState(false)
  const [bulkUserError, setBulkUserError] = useState('')
  const [bulkUserSuccess, setBulkUserSuccess] = useState('')
  const [managedUsers, setManagedUsers] = useState([])
  const [manageUsersLoading, setManageUsersLoading] = useState(false)
  const [manageUsersError, setManageUsersError] = useState('')
  const [manageUsersSuccess, setManageUsersSuccess] = useState('')
  const [editingUserId, setEditingUserId] = useState(null)
  const [editUserEmail, setEditUserEmail] = useState('')
  const [editUserPassword, setEditUserPassword] = useState('')
  const [editUserDepartment, setEditUserDepartment] = useState('')
  const [editUserBatch, setEditUserBatch] = useState('')
  const [editUserGroupName, setEditUserGroupName] = useState('')
  const [editUserRole, setEditUserRole] = useState('student')

  useEffect(() => {
    const storedUser = localStorage.getItem('authUser')
    const storedToken = localStorage.getItem('authToken')

    if (storedUser && storedToken) {
      try {
        const parsedUser = JSON.parse(storedUser)
        setUser(parsedUser)

        fetch('/api/auth/me', {
          headers: {
            Authorization: `Bearer ${storedToken}`
          }
        })
          .then((response) => response.json().then((data) => ({ response, data })))
          .then(({ response, data }) => {
            if (!response.ok) {
              if ((response.status === 401 || response.status === 403) && data?.tokenExpired) {
                localStorage.removeItem('authToken')
                localStorage.removeItem('authUser')
                setUser(null)
                setError('Session expired. Please sign in again.')
                if (window.location.pathname !== '/') {
                  window.history.pushState({}, '', '/')
                  setCurrentPath('/')
                }
              }
              return
            }

            if (data?.user) {
              localStorage.setItem('authUser', JSON.stringify(data.user))
              setUser(data.user)
            }
          })
          .catch(() => {
            // Ignore bootstrap validation network failures and keep existing session state.
          })
      } catch {
        localStorage.removeItem('authUser')
      }
    }

    const handlePopState = () => {
      setCurrentPath(window.location.pathname)
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    const publicTestId = getTestIdFromPath(currentPath)
    const studentUser = user && isStudentUser(user)

    if (studentUser) {
      if (publicTestId && hasExtensionAccessMarker()) {
        return
      }

      if (currentPath !== '/') {
        navigateTo('/')
      }

      setError('Students can only access tests through the extension.')
      return
    }

    if (user && currentPath === '/') {
      navigateTo('/dashboard')
      return
    }

    if (user && !protectedRoutes.includes(currentPath) && !publicTestId && !publicStandaloneRoutes.includes(currentPath)) {
      navigateTo('/dashboard')
    }
  }, [user, currentPath])

  useEffect(() => {
    const publicTestId = getTestIdFromPath(currentPath)
    const canAccessTest = hasExtensionAccessMarker()

    if (!publicTestId) {
      setPublicTest(null)
      setPublicTestError('')
      setPublicTestLoading(false)
      setPublicMcqAnswers({})
      return
    }

    if (!canAccessTest) {
      setPublicTest(null)
      setPublicTestError('Please access this test through the extension only.')
      setPublicTestLoading(false)
      setPublicMcqAnswers({})
      return
    }

    const fetchTest = async () => {
      setPublicTestLoading(true)
      setPublicTestError('')
      setPublicTest(null)

      try {
        const response = await fetch(`/api/tests/${publicTestId}`)
        const data = await response.json()

        if (!response.ok) {
          setPublicTestError(data.error || 'Unable to load test')
          return
        }

        setPublicTest(data.test)
      } catch {
        setPublicTestError('Unable to connect to server')
      } finally {
        setPublicTestLoading(false)
      }
    }

    fetchTest()
  }, [currentPath])

  useEffect(() => {
    if (currentPath !== '/test/manage' || !user) {
      return
    }

    loadManagedTests()
  }, [currentPath, user])

  useEffect(() => {
    if (currentPath !== '/user/manage' || !user) {
      return
    }

    loadManagedUsers()
  }, [currentPath, user])

  useEffect(() => {
    if (!publicTest) {
      setPublicMcqAnswers({})
      return
    }

    const initialAnswers = {}
    const questions = publicTest.mcqQuestions || []

    questions.forEach((question, questionIndex) => {
      const correctOptions = (question.options || [])
        .map((option, optionIndex) => (option.isCorrect ? optionIndex : -1))
        .filter((index) => index >= 0)

      initialAnswers[questionIndex] = correctOptions.length > 1 ? [] : null
    })

    setPublicMcqAnswers(initialAnswers)
  }, [publicTest])

  const getQuestionSelectionMode = (question) => {
    const correctCount = (question.options || []).filter((option) => option.isCorrect).length
    return correctCount > 1 ? 'multiple' : 'single'
  }

  const selectMcqOption = (questionIndex, optionIndex, isMultiple) => {
    setPublicMcqAnswers((previous) => {
      if (isMultiple) {
        const current = Array.isArray(previous[questionIndex]) ? previous[questionIndex] : []
        const exists = current.includes(optionIndex)
        const updated = exists
          ? current.filter((index) => index !== optionIndex)
          : [...current, optionIndex]

        return {
          ...previous,
          [questionIndex]: updated
        }
      }

      return {
        ...previous,
        [questionIndex]: optionIndex
      }
    })
  }

  const navigateTo = (path) => {
    window.history.pushState({}, '', path)
    setCurrentPath(path)
  }

  const forceLoginFromExpiredToken = () => {
    localStorage.removeItem('authToken')
    localStorage.removeItem('authUser')
    setUser(null)
    setError('Session expired. Please sign in again.')
    navigateTo('/')
  }

  const shouldRedirectToLoginFromTokenError = (response, data) => {
    if ((response.status === 401 || response.status === 403) && data?.tokenExpired) {
      forceLoginFromExpiredToken()
      return true
    }

    return false
  }

  const loadManagedTests = async () => {
    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageError('Please login again')
      return
    }

    setManageLoading(true)
    setManageError('')

    try {
      const response = await fetch('/api/tests', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setManageError(data.error || 'Unable to load tests')
        return
      }

      setManagedTests(data.tests || [])
    } catch {
      setManageError('Unable to connect to server')
    } finally {
      setManageLoading(false)
    }
  }

  const loadManagedUsers = async () => {
    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageUsersError('Please login again')
      return
    }

    setManageUsersLoading(true)
    setManageUsersError('')

    try {
      const response = await fetch('/api/users', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setManageUsersError(data.error || 'Unable to load users')
        return
      }

      setManagedUsers(data.users || [])
    } catch {
      setManageUsersError('Unable to connect to server')
    } finally {
      setManageUsersLoading(false)
    }
  }

  const deleteManagedTest = async (testId) => {
    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageError('Please login again')
      return
    }

    setManageError('')
    setManageSuccess('')

    try {
      const response = await fetch(`/api/tests/${testId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setManageError(data.error || 'Unable to delete test')
        return
      }

      setManageSuccess('Test deleted successfully')
      setManagedTests((previous) => previous.filter((test) => test.id !== testId))
    } catch {
      setManageError('Unable to connect to server')
    }
  }

  const openEditManagedTest = async (testId) => {
    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageError('Please login again')
      return
    }

    setManageError('')
    setManageSuccess('')

    try {
      const response = await fetch(`/api/tests/${testId}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setManageError(data.error || 'Unable to load test details for editing')
        return
      }

      const test = data.test || {}
      const scoring = test.scoringConfig?.mcqGeneral || {}

      setEditingManagedTestId(test.id)
      setTestTitle(test.title || '')
      setTestCode(test.testCode || '')
      setTestDuration(String(test.duration || ''))
      setTestAttemptCount(String(test.attemptCount || 1))

      const existingMcqQuestions = Array.isArray(test.mcqQuestions) ? test.mcqQuestions : []
      const existingLeetcodeQuestions = Array.isArray(test.leetcodeQuestions) ? test.leetcodeQuestions : []

      setMcqEnabled(existingMcqQuestions.length > 0)
      setLeetcodeEnabled(existingLeetcodeQuestions.length > 0)
      setMcqGeneralRightMarks(String(scoring.rightMarks ?? 1))
      setMcqGeneralNegativeMarks(String(scoring.negativeMarks ?? 0))
      setTestConfiguration({
        ...createTestConfiguration(),
        ...(test.configuration || {})
      })

      setMcqQuestions(
        existingMcqQuestions.length > 0
          ? existingMcqQuestions.map((question) => ({
              question: question.question || '',
              options: Array.isArray(question.options) && question.options.length > 0
                ? question.options.map((option) => ({
                    text: option.text || '',
                    isCorrect: Boolean(option.isCorrect),
                    partialMarks: option.partialMarks === null || option.partialMarks === undefined
                      ? ''
                      : String(option.partialMarks)
                  }))
                : [createOption(), createOption(), createOption(), createOption()],
              useGeneralScoring: Boolean(question.useGeneralScoring),
              rightMarks: String(question.rightMarks ?? 1),
              negativeMarks: String(question.negativeMarks ?? 0)
            }))
          : [createMcqQuestion()]
      )

      setLeetcodeQuestions(
        existingLeetcodeQuestions.length > 0
          ? existingLeetcodeQuestions.map((question) => ({
              url: question.url || '',
              maxMarks: String(question.maxMarks ?? ''),
              maxTestcases: String(question.maxTestcases ?? '')
            }))
          : [createLeetcodeQuestion()]
      )

      navigateTo('/test/add')
    } catch {
      setManageError('Unable to connect to server')
    }
  }

  const loadTestSubmissions = async (test) => {
    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageError('Please login again')
      return
    }

    if (submissionTestId === test.id) {
      setSubmissionTestId(null)
      setSubmissionTestTitle('')
      setManagedSubmissions([])
      setSubmissionsError('')
      setSelectedSubmissionId(null)
      return
    }

    setSubmissionsLoading(true)
    setSubmissionsError('')
    setSubmissionTestId(test.id)
    setSubmissionTestTitle(test.title)
    setSelectedSubmissionId(null)

    try {
      const response = await fetch(`/api/tests/${test.id}/submissions`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setSubmissionsError(data.error || 'Unable to load submissions')
        setManagedSubmissions([])
        return
      }

      const submissions = data.submissions || []
      setManagedSubmissions(submissions)
      setSelectedSubmissionId(submissions[0]?.id || null)
    } catch {
      setSubmissionsError('Unable to connect to server')
      setManagedSubmissions([])
    } finally {
      setSubmissionsLoading(false)
    }
  }

  const formatDateValue = (value) => {
    if (!value) {
      return 'N/A'
    }

    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
      return value
    }

    return date.toLocaleString()
  }

  const selectedSubmission = managedSubmissions.find((submission) => submission.id === selectedSubmissionId) || null

  const renderManageTestPage = () => (
    <section className="manage-tests-wrapper">
      <div className="manage-tests-header">
        <button type="button" onClick={loadManagedTests} disabled={manageLoading}>
          {manageLoading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {manageError ? <p className="error">{manageError}</p> : null}
      {manageSuccess ? <p className="success">{manageSuccess}</p> : null}

      {manageLoading ? <p>Loading tests...</p> : null}

      {!manageLoading && managedTests.length === 0 ? (
        <p>No tests found. Create one from Add Test.</p>
      ) : null}

      {!manageLoading && managedTests.length > 0 ? (
        <div className="manage-tests-list">
          {managedTests.map((test) => (
            <article key={test.id} className="manage-test-card">
              <h3>{test.title}</h3>
              <p>Test ID: {test.id}</p>
              <p>Test Code: {test.testCode}</p>
              <p>Duration: {test.duration} minutes</p>
              <p>Attempt Count: {test.attemptCount || 1}</p>
              <p>Type: {test.type}</p>
              <div className="manage-test-actions">
                <button type="button" onClick={() => window.open(test.testUrl, '_blank')}>
                  Open Test
                </button>
                <button
                  type="button"
                  onClick={() => openEditManagedTest(test.id)}
                >
                  Edit Test
                </button>
                <button
                  type="button"
                  onClick={() => loadTestSubmissions(test)}
                >
                  {submissionTestId === test.id ? 'Hide Submissions' : 'View Submissions'}
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => deleteManagedTest(test.id)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {submissionTestId ? (
        <section className="submission-viewer">
          <h3>Submissions: {submissionTestTitle}</h3>
          {submissionsLoading ? <p>Loading submissions...</p> : null}
          {submissionsError ? <p className="error">{submissionsError}</p> : null}

          {!submissionsLoading && !submissionsError && managedSubmissions.length === 0 ? (
            <p>No submissions found for this test.</p>
          ) : null}

          {!submissionsLoading && !submissionsError && managedSubmissions.length > 0 ? (
            <div className="submission-layout">
              <div className="submission-list">
                {managedSubmissions.map((submission, index) => (
                  <button
                    key={submission.id}
                    type="button"
                    className={`submission-list-item ${selectedSubmissionId === submission.id ? 'active-submission' : ''}`}
                    onClick={() => setSelectedSubmissionId(submission.id)}
                  >
                    <strong>Attempt {submission.attemptNumber || index + 1}</strong>
                    <span>{submission.submittedByEmail || (submission.userId ? `User #${submission.userId}` : 'Unknown user')}</span>
                    <span>{formatDateValue(submission.submittedAt)}</span>
                    <span>
                      Score: {submission.scoredResult?.totalScore ?? 0} / {submission.scoredResult?.maxScore ?? 0}
                    </span>
                  </button>
                ))}
              </div>

              {selectedSubmission ? (
                <article className="submission-details-card">
                  <h4>Submission Details</h4>
                  <p>Submitted by: {selectedSubmission.submittedByEmail || (selectedSubmission.userId ? `User #${selectedSubmission.userId}` : 'Unknown user')}</p>
                  <p>Attempt: {selectedSubmission.attemptNumber || 1}</p>
                  <p>Started at: {formatDateValue(selectedSubmission.startedAt)}</p>
                  <p>Submitted at: {formatDateValue(selectedSubmission.submittedAt)}</p>
                  <p>
                    Total Score: {selectedSubmission.scoredResult?.totalScore ?? 0} /
                    {' '}{selectedSubmission.scoredResult?.maxScore ?? 0}
                  </p>

                  <section className="submission-section">
                    <h5>MCQ Result</h5>
                    <p>
                      MCQ Score: {selectedSubmission.scoredResult?.mcq?.totalScore ?? 0} /
                      {' '}{selectedSubmission.scoredResult?.mcq?.maxScore ?? 0}
                    </p>

                    {(selectedSubmission.scoredResult?.mcq?.questionBreakdown || []).map((item) => (
                      <div key={`mcq-breakdown-${item.questionIndex}`} className="submission-question-row">
                        <p><strong>Q{item.questionIndex + 1}.</strong> {item.question}</p>
                        <p>Status: {item.status}</p>
                        <p>
                          Score: {item.scoreAwarded} / {item.maxScore}
                        </p>
                        <p>
                          Selected: {item.selectedOptions?.length
                            ? item.selectedOptions.map((option) => option.text).join(', ')
                            : 'No option selected'}
                        </p>
                        <p>
                          Correct: {item.correctOptions?.length
                            ? item.correctOptions.map((option) => option.text).join(', ')
                            : 'No correct option configured'}
                        </p>
                      </div>
                    ))}
                  </section>

                  <section className="submission-section">
                    <h5>Leetcode Result</h5>
                    {selectedSubmission.scoredResult?.leetcode?.latestSubmission ? (
                      <>
                        <p>Problem: {selectedSubmission.scoredResult.leetcode.latestSubmission.problemName || 'N/A'}</p>
                        <p>Status: {selectedSubmission.scoredResult.leetcode.latestSubmission.status || 'N/A'}</p>
                        <p>Language: {selectedSubmission.scoredResult.leetcode.latestSubmission.language || 'N/A'}</p>
                        <p>Runtime: {selectedSubmission.scoredResult.leetcode.latestSubmission.runtime || 'N/A'}</p>
                        <p>Memory: {selectedSubmission.scoredResult.leetcode.latestSubmission.memory || 'N/A'}</p>
                        <p>
                          Testcases: {selectedSubmission.scoredResult.leetcode.latestSubmission.testCases?.passed ?? 0}
                          {' / '}
                          {selectedSubmission.scoredResult.leetcode.latestSubmission.testCases?.total ?? 0}
                        </p>
                        <p>
                          Score: {selectedSubmission.scoredResult.leetcode.latestSubmission.scoreAwarded ?? 0}
                          {' / '}
                          {selectedSubmission.scoredResult.leetcode.latestSubmission.maxScore ?? 0}
                        </p>
                      </>
                    ) : (
                      <p>No Leetcode submission captured.</p>
                    )}
                  </section>
                </article>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
    </section>
  )

  const resetAddUserForm = () => {
    setAddUserEmail('')
    setAddUserPassword('')
    setAddUserDepartment('')
    setAddUserBatch('')
    setAddUserGroupName('')
    setAddUserRole('student')
  }

  const formatBulkUploadError = (responseData, fallbackMessage) => {
    const errorMessage = responseData?.error || fallbackMessage
    const details = Array.isArray(responseData?.details) ? responseData.details : []
    if (details.length === 0) {
      return errorMessage
    }

    return `${errorMessage}: ${details.slice(0, 3).join(' | ')}`
  }

  const triggerFileDownload = (blob, fileName) => {
    const objectUrl = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(objectUrl)
  }

  const downloadXlsTemplate = async ({ endpoint, fileName, setLoading, setError }) => {
    setError('')

    const token = localStorage.getItem('authToken')
    if (!token) {
      setError('Please login again')
      return
    }

    setLoading(true)

    try {
      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (!response.ok) {
        const data = await response.json()

        if (shouldRedirectToLoginFromTokenError(response, data)) {
          return
        }

        setError(data?.error || 'Unable to download template')
        return
      }

      const blob = await response.blob()
      triggerFileDownload(blob, fileName)
    } catch {
      setError('Unable to connect to server')
    } finally {
      setLoading(false)
    }
  }

  const handleBulkUserFileChange = (event) => {
    const file = event.target.files?.[0] || null
    setBulkUserError('')
    setBulkUserSuccess('')

    if (!file) {
      setBulkUserFile(null)
      return
    }

    if (!isXlsFileName(file.name)) {
      setBulkUserFile(null)
      setBulkUserError('Only .xls files are allowed for bulk user upload')
      return
    }

    setBulkUserFile(file)
  }

  const handleBulkUsersUpload = async () => {
    setBulkUserError('')
    setBulkUserSuccess('')

    const token = localStorage.getItem('authToken')
    if (!token) {
      setBulkUserError('Please login again')
      return
    }

    if (!bulkUserFile) {
      setBulkUserError('Please choose a .xls file first')
      return
    }

    if (!isXlsFileName(bulkUserFile.name)) {
      setBulkUserError('Only .xls files are allowed for bulk user upload')
      return
    }

    setBulkUserLoading(true)

    try {
      const payload = new FormData()
      payload.append('file', bulkUserFile)

      const response = await fetch('/api/users/bulk-upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: payload
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setBulkUserError(formatBulkUploadError(data, 'Unable to bulk upload users'))
        return
      }

      setBulkUserSuccess(
        `Users upload complete. Created: ${data.createdCount || 0}, skipped: ${data.skippedCount || 0}, rows: ${data.totalRows || 0}`
      )
      setBulkUserFile(null)
    } catch {
      setBulkUserError('Unable to connect to server')
    } finally {
      setBulkUserLoading(false)
    }
  }

  const handleDownloadUserTemplate = async () => {
    await downloadXlsTemplate({
      endpoint: '/api/users/template',
      fileName: 'users-upload-template.xls',
      setLoading: setBulkUserTemplateLoading,
      setError: setBulkUserError
    })
  }

  const handleAddUserSubmit = async (event) => {
    event.preventDefault()
    setAddUserError('')
    setAddUserSuccess('')

    const token = localStorage.getItem('authToken')
    if (!token) {
      setAddUserError('Please login again')
      return
    }

    setAddUserLoading(true)

    try {
      const response = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          email: addUserEmail,
          password: addUserPassword,
          department: addUserDepartment,
          batch: addUserBatch,
          group_name: addUserGroupName,
          role: addUserRole
        })
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setAddUserError(data.error || 'Unable to add user')
        return
      }

      setAddUserSuccess(`User created successfully (ID: ${data.userId})`)
      resetAddUserForm()
    } catch {
      setAddUserError('Unable to connect to server')
    } finally {
      setAddUserLoading(false)
    }
  }

  const startEditManagedUser = (selectedUser) => {
    setManageUsersError('')
    setManageUsersSuccess('')
    setEditingUserId(selectedUser.id)
    setEditUserEmail(selectedUser.email || '')
    setEditUserPassword('')
    setEditUserDepartment(selectedUser.department || '')
    setEditUserBatch(selectedUser.batch || '')
    setEditUserGroupName(selectedUser.group_name || '')
    setEditUserRole(normalizeUserRole(selectedUser.role))
  }

  const cancelEditManagedUser = () => {
    setEditingUserId(null)
    setEditUserEmail('')
    setEditUserPassword('')
    setEditUserDepartment('')
    setEditUserBatch('')
    setEditUserGroupName('')
    setEditUserRole('student')
  }

  const handleManageUserUpdateSubmit = async (event) => {
    event.preventDefault()
    setManageUsersError('')
    setManageUsersSuccess('')

    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageUsersError('Please login again')
      return
    }

    if (!editingUserId) {
      setManageUsersError('No user selected for editing')
      return
    }

    setManageUsersLoading(true)

    try {
      const response = await fetch(`/api/users/${editingUserId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          email: editUserEmail,
          password: editUserPassword,
          department: editUserDepartment,
          batch: editUserBatch,
          group_name: editUserGroupName,
          role: editUserRole
        })
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setManageUsersError(data.error || 'Unable to update user')
        return
      }

      setManageUsersSuccess('User updated successfully')
      cancelEditManagedUser()
      loadManagedUsers()
    } catch {
      setManageUsersError('Unable to connect to server')
    } finally {
      setManageUsersLoading(false)
    }
  }

  const deleteManagedUser = async (userId) => {
    const token = localStorage.getItem('authToken')
    if (!token) {
      setManageUsersError('Please login again')
      return
    }

    setManageUsersError('')
    setManageUsersSuccess('')
    setManageUsersLoading(true)

    try {
      const response = await fetch(`/api/users/${userId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setManageUsersError(data.error || 'Unable to delete user')
        return
      }

      if (editingUserId === userId) {
        cancelEditManagedUser()
      }

      setManageUsersSuccess('User deleted successfully')
      setManagedUsers((previous) => previous.filter((managedUser) => managedUser.id !== userId))
    } catch {
      setManageUsersError('Unable to connect to server')
    } finally {
      setManageUsersLoading(false)
    }
  }

  const renderAddUserPage = () => (
    <form onSubmit={handleAddUserSubmit} className="form section-form">
      <section className="subsection">
        <h3>Bulk Upload Users (.xls)</h3>
        <p className="muted-text">
          Required columns: email, password, role. Optional columns: department, batch, group_name.
        </p>
        <input
          type="file"
          accept=".xls"
          onChange={handleBulkUserFileChange}
        />
        <button
          type="button"
          onClick={handleBulkUsersUpload}
          disabled={bulkUserLoading || !bulkUserFile}
        >
          {bulkUserLoading ? 'Uploading...' : 'Upload Users XLS'}
        </button>
        <button
          type="button"
          onClick={handleDownloadUserTemplate}
          disabled={bulkUserTemplateLoading}
        >
          {bulkUserTemplateLoading ? 'Preparing Template...' : 'Download Users XLS Template'}
        </button>
        {bulkUserError ? <p className="error">{bulkUserError}</p> : null}
        {bulkUserSuccess ? <p className="success">{bulkUserSuccess}</p> : null}
      </section>

      <h3>Manual Add User</h3>

      <label htmlFor="add-user-email">Email</label>
      <input
        id="add-user-email"
        type="email"
        value={addUserEmail}
        onChange={(event) => setAddUserEmail(event.target.value)}
        required
      />

      <label htmlFor="add-user-password">Password</label>
      <input
        id="add-user-password"
        type="password"
        value={addUserPassword}
        onChange={(event) => setAddUserPassword(event.target.value)}
        required
      />

      <label htmlFor="add-user-department">Department</label>
      <input
        id="add-user-department"
        value={addUserDepartment}
        onChange={(event) => setAddUserDepartment(event.target.value)}
      />

      <label htmlFor="add-user-batch">Batch</label>
      <input
        id="add-user-batch"
        value={addUserBatch}
        onChange={(event) => setAddUserBatch(event.target.value)}
      />

      <label htmlFor="add-user-group">Group Name</label>
      <input
        id="add-user-group"
        value={addUserGroupName}
        onChange={(event) => setAddUserGroupName(event.target.value)}
      />

      <label htmlFor="add-user-role">Role</label>
      <select
        id="add-user-role"
        value={addUserRole}
        onChange={(event) => setAddUserRole(event.target.value)}
      >
        <option value="admin">admin</option>
        <option value="teacher">teacher</option>
        <option value="student">student</option>
      </select>

      <button type="submit" disabled={addUserLoading}>
        {addUserLoading ? 'Saving...' : 'Create User'}
      </button>

      {addUserError ? <p className="error">{addUserError}</p> : null}
      {addUserSuccess ? <p className="success">{addUserSuccess}</p> : null}
    </form>
  )

  const renderManageUserPage = () => (
    <section className="manage-tests-wrapper">
      <div className="manage-tests-header">
        <button type="button" onClick={loadManagedUsers} disabled={manageUsersLoading}>
          {manageUsersLoading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {editingUserId ? (
        <form onSubmit={handleManageUserUpdateSubmit} className="form section-form subsection">
          <h3>Editing User ID: {editingUserId}</h3>

          <label htmlFor="edit-user-email">Email</label>
          <input
            id="edit-user-email"
            type="email"
            value={editUserEmail}
            onChange={(event) => setEditUserEmail(event.target.value)}
            required
          />

          <label htmlFor="edit-user-password">New Password (optional)</label>
          <input
            id="edit-user-password"
            type="password"
            value={editUserPassword}
            onChange={(event) => setEditUserPassword(event.target.value)}
          />

          <label htmlFor="edit-user-department">Department</label>
          <input
            id="edit-user-department"
            value={editUserDepartment}
            onChange={(event) => setEditUserDepartment(event.target.value)}
          />

          <label htmlFor="edit-user-batch">Batch</label>
          <input
            id="edit-user-batch"
            value={editUserBatch}
            onChange={(event) => setEditUserBatch(event.target.value)}
          />

          <label htmlFor="edit-user-group">Group Name</label>
          <input
            id="edit-user-group"
            value={editUserGroupName}
            onChange={(event) => setEditUserGroupName(event.target.value)}
          />

          <label htmlFor="edit-user-role">Role</label>
          <select
            id="edit-user-role"
            value={editUserRole}
            onChange={(event) => setEditUserRole(event.target.value)}
          >
            <option value="admin">admin</option>
            <option value="teacher">teacher</option>
            <option value="student">student</option>
          </select>

          <button type="submit" disabled={manageUsersLoading}>
            {manageUsersLoading ? 'Saving...' : 'Update User'}
          </button>
          <button type="button" onClick={cancelEditManagedUser}>
            Cancel Edit
          </button>
        </form>
      ) : null}

      {manageUsersError ? <p className="error">{manageUsersError}</p> : null}
      {manageUsersSuccess ? <p className="success">{manageUsersSuccess}</p> : null}

      {!manageUsersLoading && managedUsers.length === 0 ? (
        <p>No users found.</p>
      ) : null}

      {!manageUsersLoading && managedUsers.length > 0 ? (
        <div className="manage-tests-list">
          {managedUsers.map((managedUser) => (
            <article key={managedUser.id} className="manage-test-card">
              <h3>{managedUser.email}</h3>
              <p>User ID: {managedUser.id}</p>
              <p>Role: {managedUser.role || 'user'}</p>
              <p>Department: {managedUser.department || 'N/A'}</p>
              <p>Batch: {managedUser.batch || 'N/A'}</p>
              <p>Group: {managedUser.group_name || 'N/A'}</p>
              <div className="manage-test-actions">
                <button
                  type="button"
                  onClick={() => startEditManagedUser(managedUser)}
                >
                  Edit User
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => {
                    const shouldDelete = window.confirm(
                      `Are you sure you want to delete user ${managedUser.email}? This will permanently delete their related test data.`
                    )
                    if (shouldDelete) {
                      deleteManagedUser(managedUser.id)
                    }
                  }}
                >
                  Delete User
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  )

  const handleLogout = () => {
    localStorage.removeItem('authToken')
    localStorage.removeItem('authUser')
    setUser(null)
    navigateTo('/')
  }

  const addMcqQuestion = () => {
    setMcqQuestions((previous) => [...previous, createMcqQuestion()])
  }

  const removeMcqQuestion = (questionIndex) => {
    setMcqQuestions((previous) => {
      if (previous.length <= 1) {
        return previous
      }

      return previous.filter((_, index) => index !== questionIndex)
    })
  }

  const addLeetcodeQuestion = () => {
    setLeetcodeQuestions((previous) => [...previous, createLeetcodeQuestion()])
  }

  const removeLeetcodeQuestion = (questionIndex) => {
    setLeetcodeQuestions((previous) => {
      if (previous.length <= 1) {
        return previous
      }

      return previous.filter((_, index) => index !== questionIndex)
    })
  }

  const updateTestConfiguration = (key, value) => {
    setTestConfiguration((previous) => ({
      ...previous,
      [key]: value
    }))
  }

  const updateMcqQuestionField = (questionIndex, key, value) => {
    setMcqQuestions((previous) =>
      previous.map((item, index) =>
        index === questionIndex ? { ...item, [key]: value } : item
      )
    )
  }

  const updateMcqOptionField = (questionIndex, optionIndex, key, value) => {
    setMcqQuestions((previous) =>
      previous.map((question, index) => {
        if (index !== questionIndex) {
          return question
        }

        const updatedOptions = question.options.map((option, currentOptionIndex) =>
          currentOptionIndex === optionIndex ? { ...option, [key]: value } : option
        )

        return {
          ...question,
          options: updatedOptions
        }
      })
    )
  }

  const updateLeetcodeQuestionField = (questionIndex, key, value) => {
    setLeetcodeQuestions((previous) =>
      previous.map((item, index) =>
        index === questionIndex ? { ...item, [key]: value } : item
      )
    )
  }

  const resetAddTestForm = () => {
    setEditingManagedTestId(null)
    setTestTitle('')
    setTestCode('')
    setTestDuration('')
    setTestAttemptCount('1')
    setMcqEnabled(false)
    setMcqQuestions([createMcqQuestion()])
    setMcqGeneralRightMarks('1')
    setMcqGeneralNegativeMarks('0')
    setLeetcodeEnabled(false)
    setLeetcodeQuestions([createLeetcodeQuestion()])
    setTestConfiguration(createTestConfiguration())
  }

  const handleBulkTestFileChange = (event) => {
    const file = event.target.files?.[0] || null
    setBulkTestError('')
    setBulkTestSuccess('')

    if (!file) {
      setBulkTestFile(null)
      return
    }

    if (!isXlsFileName(file.name)) {
      setBulkTestFile(null)
      setBulkTestError('Only .xls files are allowed for bulk question upload')
      return
    }

    setBulkTestFile(file)
  }

  const handleBulkQuestionsUpload = async () => {
    setBulkTestError('')
    setBulkTestSuccess('')

    const token = localStorage.getItem('authToken')
    if (!token) {
      setBulkTestError('Please login again')
      return
    }

    if (!bulkTestFile) {
      setBulkTestError('Please choose a .xls file first')
      return
    }

    if (!isXlsFileName(bulkTestFile.name)) {
      setBulkTestError('Only .xls files are allowed for bulk question upload')
      return
    }

    setBulkTestLoading(true)

    try {
      const payload = new FormData()
      payload.append('file', bulkTestFile)

      const response = await fetch('/api/tests/questions-upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: payload
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setBulkTestError(formatBulkUploadError(data, 'Unable to bulk upload questions'))
        return
      }

      const uploadedMcqQuestions = Array.isArray(data.mcqQuestions) ? data.mcqQuestions : []
      const uploadedLeetcodeQuestions = Array.isArray(data.leetcodeQuestions) ? data.leetcodeQuestions : []

      if (uploadedMcqQuestions.length === 0 && uploadedLeetcodeQuestions.length === 0) {
        setBulkTestError('No valid MCQ or Leetcode questions found in uploaded file')
        return
      }

      if (uploadedMcqQuestions.length > 0) {
        setMcqEnabled(true)
        setMcqQuestions(uploadedMcqQuestions)
      }

      if (uploadedLeetcodeQuestions.length > 0) {
        setLeetcodeEnabled(true)
        setLeetcodeQuestions(uploadedLeetcodeQuestions)
      }

      setBulkTestSuccess(
        `Questions upload complete. Loaded MCQ: ${uploadedMcqQuestions.length}, Leetcode: ${uploadedLeetcodeQuestions.length}.`
      )
      setBulkTestFile(null)
    } catch {
      setBulkTestError('Unable to connect to server')
    } finally {
      setBulkTestLoading(false)
    }
  }

  const handleDownloadTestTemplate = async () => {
    await downloadXlsTemplate({
      endpoint: '/api/tests/template',
      fileName: 'questions-upload-template.xls',
      setLoading: setBulkTestTemplateLoading,
      setError: setBulkTestError
    })
  }

  const handleAddTestSubmit = async (event) => {
    event.preventDefault()
    setAddTestError('')
    setAddTestSuccess('')

    const token = localStorage.getItem('authToken')
    if (!token) {
      setAddTestError('Please login again')
      return
    }

    setAddTestLoading(true)

    const warningLimit = Math.max(1, Number(testConfiguration.appSwitchWarningLimit || 3))
    const autoSubmitCount = Math.max(warningLimit + 1, Number(testConfiguration.appSwitchAutoSubmitCount || 4))

    const sanitizedConfiguration = {
      ...testConfiguration,
      closeNonTestTabs: Boolean(testConfiguration.closeNonTestTabs),
      trackApplicationSwitch: Boolean(testConfiguration.trackApplicationSwitch),
      appSwitchWarningLimit: warningLimit,
      appSwitchAutoSubmitCount: autoSubmitCount
    }

    const payload = {
      title: testTitle,
      testCode,
      duration: Number(testDuration),
      attemptCount: Number(testAttemptCount || 1),
      configuration: sanitizedConfiguration,
      mcq: {
        enabled: mcqEnabled,
        generalScoring: {
          rightMarks: Number(mcqGeneralRightMarks || 1),
          negativeMarks: Number(mcqGeneralNegativeMarks || 0)
        },
        questions: mcqEnabled
          ? mcqQuestions.map((question) => ({
              question: question.question,
              useGeneralScoring: question.useGeneralScoring,
              rightMarks: question.useGeneralScoring
                ? Number(mcqGeneralRightMarks || 1)
                : Number(question.rightMarks || 1),
              negativeMarks: question.useGeneralScoring
                ? Number(mcqGeneralNegativeMarks || 0)
                : Number(question.negativeMarks || 0),
              options: question.options.map((option) => ({
                text: option.text,
                isCorrect: option.isCorrect,
                partialMarks: option.partialMarks === '' ? null : Number(option.partialMarks)
              }))
            }))
          : []
      },
      leetcode: {
        enabled: leetcodeEnabled,
        questions: leetcodeEnabled
          ? leetcodeQuestions.map((question) => ({
              url: question.url,
              maxMarks: Number(question.maxMarks || 0),
              maxTestcases: Number(question.maxTestcases || 0)
            }))
          : []
      }
    }

    const requestUrl = editingManagedTestId
      ? `/api/tests/${editingManagedTestId}`
      : '/api/tests'
    const requestMethod = editingManagedTestId ? 'PUT' : 'POST'

    try {
      const response = await fetch(requestUrl, {
        method: requestMethod,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      })

      const data = await response.json()

      if (shouldRedirectToLoginFromTokenError(response, data)) {
        return
      }

      if (!response.ok) {
        setAddTestError(data.error || 'Unable to save test')
        return
      }

      setAddTestSuccess(
        editingManagedTestId
          ? `Test updated successfully (ID: ${data.testId})`
          : `Test created successfully (ID: ${data.testId})`
      )

      if (editingManagedTestId) {
        navigateTo('/test/manage')
        loadManagedTests()
      }

      resetAddTestForm()
    } catch (requestError) {
      setAddTestError('Unable to connect to server')
    } finally {
      setAddTestLoading(false)
    }
  }

  const renderAddTestPage = () => (
    <form onSubmit={handleAddTestSubmit} className="form section-form">
      <h3>Add Test</h3>

      {editingManagedTestId ? (
        <section className="subsection">
          <h3>Editing Test ID: {editingManagedTestId}</h3>
          <button
            type="button"
            onClick={() => {
              resetAddTestForm()
              navigateTo('/test/manage')
            }}
          >
            Cancel Edit
          </button>
        </section>
      ) : null}

      <label htmlFor="test-title">Test Title</label>
      <input
        id="test-title"
        value={testTitle}
        onChange={(event) => setTestTitle(event.target.value)}
        required
      />

      <label htmlFor="test-code">Test Code</label>
      <input
        id="test-code"
        value={testCode}
        onChange={(event) => setTestCode(event.target.value)}
        required
      />

      <label htmlFor="test-duration">Test Duration (minutes)</label>
      <input
        id="test-duration"
        type="number"
        min="1"
        value={testDuration}
        onChange={(event) => setTestDuration(event.target.value)}
        required
      />

      <label htmlFor="test-attempt-count">Attempt Count</label>
      <input
        id="test-attempt-count"
        type="number"
        min="1"
        step="1"
        value={testAttemptCount}
        onChange={(event) => setTestAttemptCount(event.target.value)}
        required
      />

      <section className="subsection">
        <h3>Bulk Upload Questions (.xls)</h3>
        <p className="muted-text">
          Required columns: question_type.
          For mcq rows use question, option_1, option_2, option_3, option_4, correct_options.
          For leetcode rows use leetcode_url.
          Optional columns: use_general_scoring, right_marks, negative_marks, partial_1, partial_2, partial_3, partial_4, max_marks, max_testcases.
        </p>
        <input
          type="file"
          accept=".xls"
          onChange={handleBulkTestFileChange}
        />
        <button
          type="button"
          onClick={handleBulkQuestionsUpload}
          disabled={bulkTestLoading || !bulkTestFile}
        >
          {bulkTestLoading ? 'Uploading...' : 'Upload Questions XLS'}
        </button>
        <button
          type="button"
          onClick={handleDownloadTestTemplate}
          disabled={bulkTestTemplateLoading}
        >
          {bulkTestTemplateLoading ? 'Preparing Template...' : 'Download Questions XLS Template'}
        </button>
        {bulkTestError ? <p className="error">{bulkTestError}</p> : null}
        {bulkTestSuccess ? <p className="success">{bulkTestSuccess}</p> : null}
      </section>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={mcqEnabled}
          onChange={(event) => setMcqEnabled(event.target.checked)}
        />
        Add MCQ (Optional)
      </label>

      {mcqEnabled ? (
        <section className="subsection">
          <h3>MCQ Settings</h3>

          <label htmlFor="mcq-general-right">General Right Marks (Default: 1)</label>
          <input
            id="mcq-general-right"
            type="number"
            step="0.01"
            value={mcqGeneralRightMarks}
            onChange={(event) => setMcqGeneralRightMarks(event.target.value)}
          />

          <label htmlFor="mcq-general-negative">General Negative Marks (Default: 0)</label>
          <input
            id="mcq-general-negative"
            type="number"
            step="0.01"
            value={mcqGeneralNegativeMarks}
            onChange={(event) => setMcqGeneralNegativeMarks(event.target.value)}
          />

          {mcqQuestions.map((question, questionIndex) => (
            <div key={`mcq-${questionIndex}`} className="question-card">
              <h4>MCQ Question {questionIndex + 1}</h4>
              <button
                type="button"
                className="danger-button"
                onClick={() => removeMcqQuestion(questionIndex)}
                disabled={mcqQuestions.length <= 1}
              >
                Remove MCQ Question
              </button>
              <label>Question</label>
              <input
                value={question.question}
                onChange={(event) =>
                  updateMcqQuestionField(questionIndex, 'question', event.target.value)
                }
              />

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={question.useGeneralScoring}
                  onChange={(event) =>
                    updateMcqQuestionField(questionIndex, 'useGeneralScoring', event.target.checked)
                  }
                />
                Use general marks for this question
              </label>

              {!question.useGeneralScoring ? (
                <>
                  <label>Right Marks (Question-level)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={question.rightMarks}
                    onChange={(event) =>
                      updateMcqQuestionField(questionIndex, 'rightMarks', event.target.value)
                    }
                  />

                  <label>Negative Marks (Question-level)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={question.negativeMarks}
                    onChange={(event) =>
                      updateMcqQuestionField(questionIndex, 'negativeMarks', event.target.value)
                    }
                  />
                </>
              ) : null}

              <h5>Options</h5>
              {question.options.map((option, optionIndex) => (
                <div key={`option-${questionIndex}-${optionIndex}`} className="option-row">
                  <input
                    placeholder={`Option ${optionIndex + 1}`}
                    value={option.text}
                    onChange={(event) =>
                      updateMcqOptionField(questionIndex, optionIndex, 'text', event.target.value)
                    }
                  />
                  <label className="checkbox-row compact-row">
                    <input
                      type="checkbox"
                      checked={option.isCorrect}
                      onChange={(event) =>
                        updateMcqOptionField(questionIndex, optionIndex, 'isCorrect', event.target.checked)
                      }
                    />
                    Correct
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Partial marks (optional)"
                    value={option.partialMarks}
                    onChange={(event) =>
                      updateMcqOptionField(questionIndex, optionIndex, 'partialMarks', event.target.value)
                    }
                  />
                </div>
              ))}
            </div>
          ))}

          <button type="button" onClick={addMcqQuestion}>
            Add MCQ Question
          </button>
        </section>
      ) : null}

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={leetcodeEnabled}
          onChange={(event) => setLeetcodeEnabled(event.target.checked)}
        />
        Add Leetcode Question (Optional)
      </label>

      {leetcodeEnabled ? (
        <section className="subsection">
          <h3>Leetcode Questions</h3>
          {leetcodeQuestions.map((question, index) => (
            <div key={`leetcode-${index}`} className="question-card">
              <h4>Leetcode Question {index + 1}</h4>
              <button
                type="button"
                className="danger-button"
                onClick={() => removeLeetcodeQuestion(index)}
                disabled={leetcodeQuestions.length <= 1}
              >
                Remove Leetcode Question
              </button>

              <label>Leetcode URL</label>
              <input
                value={question.url}
                onChange={(event) =>
                  updateLeetcodeQuestionField(index, 'url', event.target.value)
                }
              />

              <label>Max Marks</label>
              <input
                type="number"
                step="0.01"
                value={question.maxMarks}
                onChange={(event) =>
                  updateLeetcodeQuestionField(index, 'maxMarks', event.target.value)
                }
              />

              <label>Max Testcases</label>
              <input
                type="number"
                min="1"
                step="1"
                value={question.maxTestcases}
                onChange={(event) =>
                  updateLeetcodeQuestionField(index, 'maxTestcases', event.target.value)
                }
              />
              <p className="muted-text">
                Score formula: (passed testcases / max testcases) * max marks
              </p>
            </div>
          ))}

          <button type="button" onClick={addLeetcodeQuestion}>
            Add Leetcode Question
          </button>
        </section>
      ) : null}

      <section className="subsection">
        <h3>Test Configuration</h3>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={testConfiguration.restrictTabSwitching}
            onChange={(event) =>
              updateTestConfiguration('restrictTabSwitching', event.target.checked)
            }
          />
          Restrict tab switching
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={testConfiguration.preventCopyPaste}
            onChange={(event) =>
              updateTestConfiguration('preventCopyPaste', event.target.checked)
            }
          />
          Prevent copy and paste
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={testConfiguration.requireFullScreen}
            onChange={(event) =>
              updateTestConfiguration('requireFullScreen', event.target.checked)
            }
          />
          Require full screen mode
        </label>

        {testConfiguration.restrictTabSwitching ? (
          <>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={testConfiguration.closeNonTestTabs}
                onChange={(event) =>
                  updateTestConfiguration('closeNonTestTabs', event.target.checked)
                }
              />
              Auto-close non-test tabs during test
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={testConfiguration.trackApplicationSwitch}
                onChange={(event) =>
                  updateTestConfiguration('trackApplicationSwitch', event.target.checked)
                }
              />
              Track application switching (outside Chrome)
            </label>

            {testConfiguration.trackApplicationSwitch ? (
              <>
                <label htmlFor="app-switch-warning-limit">Application switch warning count</label>
                <input
                  id="app-switch-warning-limit"
                  type="number"
                  min="1"
                  value={testConfiguration.appSwitchWarningLimit}
                  onChange={(event) =>
                    updateTestConfiguration(
                      'appSwitchWarningLimit',
                      Math.max(1, Number(event.target.value || 1))
                    )
                  }
                />

                <label htmlFor="app-switch-auto-submit-count">Auto-submit on violation count</label>
                <input
                  id="app-switch-auto-submit-count"
                  type="number"
                  min={String(Number(testConfiguration.appSwitchWarningLimit || 1) + 1)}
                  value={testConfiguration.appSwitchAutoSubmitCount}
                  onChange={(event) =>
                    updateTestConfiguration(
                      'appSwitchAutoSubmitCount',
                      Math.max(
                        Number(testConfiguration.appSwitchWarningLimit || 1) + 1,
                        Number(event.target.value || 2)
                      )
                    )
                  }
                />

                <p className="muted-text">
                  Warning is shown until the warning count. On the auto-submit count, test is submitted automatically.
                </p>
              </>
            ) : null}
          </>
        ) : null}
      </section>

      <button type="submit" disabled={addTestLoading}>
        {addTestLoading ? 'Saving...' : editingManagedTestId ? 'Update Test' : 'Create Test'}
      </button>

      {addTestError ? <p className="error">{addTestError}</p> : null}
      {addTestSuccess ? <p className="success">{addTestSuccess}</p> : null}
    </form>
  )

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setUser(null)
    setIsLoading(true)

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          email,
          password
        })
      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || 'Login failed')
        return
      }

      localStorage.setItem('authToken', data.token)
      localStorage.setItem('authUser', JSON.stringify(data.user))
      setUser(data.user)

      if (isStudentUser(data.user)) {
        setError('Students can only access tests through the extension.')
        navigateTo('/')
        return
      }

      navigateTo('/dashboard')
    } catch (requestError) {
      setError('Unable to connect to server')
    } finally {
      setIsLoading(false)
    }
  }

  const renderDownloadPage = () => (
    <main className="page">
      <section className="card public-test-card">
        <h1>Install Chrome Extension</h1>
        <p>Download the latest extension CRX package from server and install it in Chrome.</p>

        {(() => {
          const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:'
          const hostName = window.location.hostname
          const directDownloadUrl = `${protocol}//${hostName}:${serverApiPort}/download`

          return (
            <p>
              <a href={directDownloadUrl}>Download Extension CRX</a>
            </p>
          )
        })()}

        {window.location.hostname === 'localhost' ? (
          <p className="error">Open this page using your laptop IP (not localhost) for backend download access.</p>
        ) : null}

        <ol>
          <li>Open <strong>chrome://extensions/</strong> in Chrome.</li>
          <li>Enable <strong>Developer mode</strong>.</li>
          <li>Install the downloaded CRX file.</li>
          <li>If blocked by browser policy, use <strong>Load unpacked</strong> with the extension folder.</li>
        </ol>
      </section>
    </main>
  )

  const publicTestId = getTestIdFromPath(currentPath)
  const canAccessTest = hasExtensionAccessMarker()

  if (currentPath === '/download') {
    return renderDownloadPage()
  }

  if (publicTestId) {
    return (
      <main className="page">
        <section className="card public-test-card">
          {!canAccessTest ? (
            <p className="error">Please access this test through the extension only.</p>
          ) : null}
          {publicTestLoading ? <p>Loading test...</p> : null}
          {canAccessTest && !publicTestLoading && publicTestError ? <p className="error">{publicTestError}</p> : null}
          {canAccessTest && !publicTestLoading && !publicTestError && publicTest ? (
            <>
              {(publicTest.mcqQuestions || []).length > 0 ? (
                <section className="public-mcq-section">
                  <h2>MCQ Section</h2>
                  {(() => {
                    const allQuestions = publicTest.mcqQuestions || []
                    const queryValue = Number(new URLSearchParams(window.location.search).get('q'))
                    const requestedQuestionIndex = Number.isNaN(queryValue)
                      ? 0
                      : Math.max(0, queryValue - 1)
                    const safeQuestionIndex = Math.min(requestedQuestionIndex, allQuestions.length - 1)
                    const question = allQuestions[safeQuestionIndex]
                    const questionIndex = safeQuestionIndex
                    const selectionMode = getQuestionSelectionMode(question)
                    const selectedValue = publicMcqAnswers[questionIndex]

                    return (
                      <article key={`public-mcq-${questionIndex}`} className="public-mcq-card">
                        <p className="muted-text">
                          Question {questionIndex + 1} of {allQuestions.length}
                        </p>
                        <h3>
                          Q{questionIndex + 1}. {question.question || 'Untitled Question'}
                        </h3>
                        <p className="muted-text">
                          {selectionMode === 'multiple'
                            ? 'Select one or more options'
                            : 'Select one option'}
                        </p>

                        <div className="public-options-list">
                          {(question.options || []).map((option, optionIndex) => {
                            const isSelected = selectionMode === 'multiple'
                              ? Array.isArray(selectedValue) && selectedValue.includes(optionIndex)
                              : selectedValue === optionIndex

                            return (
                              <label
                                key={`public-option-${questionIndex}-${optionIndex}`}
                                className={`public-option ${isSelected ? 'selected-option' : ''}`}
                              >
                                <input
                                  type={selectionMode === 'multiple' ? 'checkbox' : 'radio'}
                                  name={`public-mcq-${questionIndex}`}
                                  checked={Boolean(isSelected)}
                                  onChange={() =>
                                    selectMcqOption(
                                      questionIndex,
                                      optionIndex,
                                      selectionMode === 'multiple'
                                    )
                                  }
                                />
                                <span>{option.text || `Option ${optionIndex + 1}`}</span>
                              </label>
                            )
                          })}
                        </div>
                        <p className="muted-text">Use extension overlay buttons for question navigation.</p>
                      </article>
                    )
                  })()}
                </section>
              ) : null}
            </>
          ) : null}
        </section>
      </main>
    )
  }

  if (user && protectedRoutes.includes(currentPath)) {
    if (isStudentUser(user)) {
      return (
        <main className="page">
          <section className="card">
            <h1>Access Denied</h1>
            <p className="error">Students can only access tests through the extension.</p>
          </section>
        </main>
      )
    }

    let pageTitle = 'Dashboard'

    if (currentPath === '/test/add') {
      pageTitle = 'Add Test'
    }

    if (currentPath === '/test/manage') {
      pageTitle = 'Manage Test'
    }

    if (currentPath === '/user/add') {
      pageTitle = 'Add User'
    }

    if (currentPath === '/user/manage') {
      pageTitle = 'Manage User'
    }

    let content = (
      <>
        <p className="success">Welcome, {user.email}</p>
      </>
    )

    if (currentPath === '/test/add') {
      content = renderAddTestPage()
    }

    if (currentPath === '/test/manage') {
      content = renderManageTestPage()
    }

    if (currentPath === '/user/add') {
      content = renderAddUserPage()
    }

    if (currentPath === '/user/manage') {
      content = renderManageUserPage()
    }

    return (
      <main className="app-layout">
        <aside className="sidebar">
          <div className="sidebar-header">
            <div className="sidebar-logo">IA</div>
            <span className="sidebar-brand">IAmNeo</span>
          </div>

          <nav>
            <p className="sidebar-title">Tests</p>
            <button
              type="button"
              className={`nav-button ${currentPath === '/test/add' ? 'active' : ''}`}
              onClick={() => navigateTo('/test/add')}
            >
              <svg className="nav-button-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              Add Test
            </button>
            <button
              type="button"
              className={`nav-button ${currentPath === '/test/manage' ? 'active' : ''}`}
              onClick={() => navigateTo('/test/manage')}
            >
              <svg className="nav-button-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
              Manage Tests
            </button>

            <p className="sidebar-title">Users</p>
            <button
              type="button"
              className={`nav-button ${currentPath === '/user/add' ? 'active' : ''}`}
              onClick={() => navigateTo('/user/add')}
            >
              <svg className="nav-button-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
              Add User
            </button>
            <button
              type="button"
              className={`nav-button ${currentPath === '/user/manage' ? 'active' : ''}`}
              onClick={() => navigateTo('/user/manage')}
            >
              <svg className="nav-button-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
              Manage Users
            </button>
          </nav>

          <div className="sidebar-footer">
            <div className="sidebar-user">
              <div className="sidebar-user-avatar">{user?.email?.charAt(0).toUpperCase() || 'U'}</div>
              <div className="sidebar-user-info">
                <div className="sidebar-user-email">{user?.email || 'User'}</div>
                <div className="sidebar-user-role">{user?.role || 'Admin'}</div>
              </div>
            </div>
            <button type="button" className="nav-button danger-button" onClick={handleLogout}>
              <svg className="nav-button-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
              Logout
            </button>
          </div>
        </aside>

        <section className="content">
          <header className="content-header">
            <h1>{pageTitle}</h1>
            {currentPath === '/dashboard' && <p>Welcome back! Select an option from the sidebar to get started.</p>}
          </header>
          {content}
        </section>
      </main>
    )
  }

  return (
    <main className="page">
      <section className="card">
        <h1>IAmNeo</h1>
        <p className="card-subtitle">Sign in to your account</p>
        <form onSubmit={handleSubmit} className="form">
          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              placeholder="your@email.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          <button type="submit" disabled={isLoading}>
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {error ? <p className="error">{error}</p> : null}

        {user ? (
          <p className="success">Logged in as {user.email}</p>
        ) : null}
      </section>
    </main>
  )
}

export default App
