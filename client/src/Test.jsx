import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'

function Test() {
  const { id } = useParams()
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [markedForReview, setMarkedForReview] = useState(new Set())
  const [submitted, setSubmitted] = useState(false)
  const [phase, setPhase] = useState('mcq')
  const [mcqQuestions, setMcqQuestions] = useState([])
  const [codingQuestions, setCodingQuestions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [testInfo, setTestInfo] = useState(null)

  // Fetch questions from server
  useEffect(() => {
    const fetchQuestions = async () => {
      try {
        const url = id ? `/api/tests/${id}/questions` : '/api/questions'
        const response = await fetch(url)
        if (!response.ok) {
          throw new Error('Failed to fetch questions')
        }
        const data = await response.json()
        setMcqQuestions(data.mcq || [])
        setCodingQuestions(data.coding || [])
        if (data.test) {
          setTestInfo(data.test)
        }
        // Set initial phase based on available questions
        if ((data.mcq || []).length > 0) {
          setPhase('mcq')
        } else if ((data.coding || []).length > 0) {
          setPhase('coding')
        }
        setLoading(false)
      } catch (err) {
        setError(err.message)
        setLoading(false)
      }
    }

    fetchQuestions()
  }, [])

  // Handle URL navigation parameters
  useEffect(() => {
    if (!loading && !error) {
      const urlParams = new URLSearchParams(window.location.search);
      const navigateTo = urlParams.get('navigateTo');
      
      if (navigateTo) {
        const questionId = parseInt(navigateTo);
        if (questionId >= 1 && questionId <= 5) {
          // MCQ question
          setPhase('mcq');
          setCurrentQuestionIndex(questionId - 1);
        } else if (questionId >= 6 && questionId <= 7) {
          // Coding question
          setPhase('coding');
          setCurrentQuestionIndex(questionId - 6);
        }
        
        // Clean up URL
        const url = new URL(window.location);
        url.searchParams.delete('navigateTo');
        window.history.replaceState({}, '', url);
      }
    }
  }, [loading, error]);

  // Listen for navigation messages from extension
  useEffect(() => {
    const handleMessage = (event) => {
      if (event.data.type === 'navigateToQuestion') {
        const questionId = event.data.questionId;
        if (questionId >= 1 && questionId <= 5) {
          // MCQ question
          setPhase('mcq');
          setCurrentQuestionIndex(questionId - 1);
        } else if (questionId >= 6 && questionId <= 7) {
          // Coding question - navigate to LeetCode in same window
          const codingIndex = questionId - 6;
          if (codingQuestions.length > codingIndex) {
            const codingQuestion = codingQuestions[codingIndex];
            if (codingQuestion && codingQuestion.url) {
              // Store current question info and test URL for the sidebar
              localStorage.setItem('currentQuestionId', questionId.toString());
              localStorage.setItem('currentQuestionUrl', codingQuestion.url);
              localStorage.setItem('questionType', 'coding');
              localStorage.setItem('testUrl', window.location.href);
              
              // Navigate to LeetCode in same window
              window.location.href = codingQuestion.url;
            }
          }
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [codingQuestions]);

  // Send sidebar updates to extension
  useEffect(() => {
    // Send to all potential extension windows
    window.postMessage({
      type: 'updateSidebar',
      phase,
      currentIndex: currentQuestionIndex,
      answers,
      markedForReview: Array.from(markedForReview)
    }, '*');
  }, [phase, currentQuestionIndex, answers, markedForReview]);

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Arial, sans-serif', margin: 0, padding: 0, alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <h1>Loading questions...</h1>
          <p>Please wait while we fetch the questions from the server.</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Arial, sans-serif', margin: 0, padding: 0, alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <h1>Error loading questions</h1>
          <p>{error}</p>
          <button onClick={() => window.location.reload()}>Retry</button>
        </div>
      </div>
    )
  }

  const handleChange = (answer) => {
    setAnswers(prev => ({ ...prev, [currentQuestion.id]: answer }))
  }

  const handlePrev = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex(currentQuestionIndex - 1)
    } else if (phase === 'coding') {
      // Go back to last MCQ
      setPhase('mcq')
      setCurrentQuestionIndex(mcqQuestions.length - 1)
    }
  }

  const handleNext = () => {
    if (phase === 'mcq' && currentQuestionIndex < mcqQuestions.length - 1) {
      setCurrentQuestionIndex(currentQuestionIndex + 1)
    } else if (phase === 'mcq' && currentQuestionIndex === mcqQuestions.length - 1) {
      // Move to coding - open first coding question on LeetCode
      const firstCodingQuestion = codingQuestions[0];
      if (firstCodingQuestion && firstCodingQuestion.url) {
        // Store current question info for the sidebar
        localStorage.setItem('currentQuestionId', '6');
        localStorage.setItem('currentQuestionUrl', firstCodingQuestion.url);
        localStorage.setItem('questionType', 'coding');
        localStorage.setItem('testUrl', window.location.href);
        
        // Navigate to LeetCode in same window
        window.location.href = firstCodingQuestion.url;
      }
    } else if (phase === 'coding' && currentQuestionIndex < codingQuestions.length - 1) {
      setCurrentQuestionIndex(currentQuestionIndex + 1)
    } else {
      handleSubmit()
    }
  }

  const handleClear = () => {
    setAnswers(prev => {
      const newAnswers = { ...prev }
      delete newAnswers[currentQuestion.id]
      return newAnswers
    })
  }

  const handleMarkForReview = () => {
    setMarkedForReview(prev => {
      const newMarked = new Set(prev)
      if (newMarked.has(currentQuestion.id)) {
        newMarked.delete(currentQuestion.id)
      } else {
        newMarked.add(currentQuestion.id)
      }
      return newMarked
    })
  }

  const handleSubmit = () => {
    setSubmitted(true)
  }

  const questions = phase === 'mcq' ? mcqQuestions : codingQuestions

  if (submitted) {
    const allQuestions = [...mcqQuestions, ...codingQuestions]
    return (
      <div style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Arial, sans-serif', margin: 0, padding: 0 }}>
        {/* Side Panel */}
        <div style={{ 
          width: '250px', 
          backgroundColor: '#2c3e50', 
          borderRight: '1px solid #34495e',
          overflow: 'hidden',
          position: 'fixed',
          left: 0,
          top: 0,
          height: '100vh',
          zIndex: 1000
        }}>
          <div style={{ padding: '15px', borderBottom: '1px solid #34495e' }}>
            <h3 style={{ margin: 0, color: 'white' }}>Questions</h3>
          </div>
          <div style={{ padding: '15px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px' }}>
              {allQuestions.map((q, index) => (
                <button
                  key={q.id}
                  disabled
                  style={{
                    padding: '10px',
                    backgroundColor: answers[q.id] ? '#4CAF50' : 
                                    markedForReview.has(q.id) ? '#FF9800' : '#ccc',
                    color: 'white',
                    border: 'none',
                    borderRadius: '5px',
                    fontSize: '16px',
                    fontWeight: 'bold',
                    cursor: 'not-allowed'
                  }}
                >
                  {index + 1}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div style={{ 
          flex: 1, 
          padding: '20px', 
          marginLeft: '250px',
          minHeight: '100vh',
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center' 
        }}>
          <div style={{ textAlign: 'center' }}>
            <h1>Test Submitted</h1>
            <p>Thank you for completing the test. Your answers have been recorded.</p>
            <button onClick={() => { 
              setSubmitted(false); 
              setAnswers({}); 
              setMarkedForReview(new Set());
              setCurrentQuestionIndex(0);
              setPhase('mcq');
            }}>Take Test Again</button>
          </div>
        </div>
      </div>
    )
  }
  const currentQuestion = questions[currentQuestionIndex]
  const currentAnswer = answers[currentQuestion?.id]
  const isMarked = markedForReview.has(currentQuestion?.id)

  return (
    <div style={{ display: 'flex', minHeight: '100vh', fontFamily: 'Arial, sans-serif', margin: 0, padding: 0 }}>
      {/* Main Content - Full Width */}
      <div style={{ 
        flex: 1, 
        padding: '20px',
        minHeight: '100vh'
      }}>
        {testInfo && (
          <div style={{ marginBottom: '20px', padding: '10px', backgroundColor: '#f8f9fa', borderRadius: '4px' }}>
            <h2>{testInfo.name}</h2>
            <p>{testInfo.description}</p>
            <p><strong>Duration:</strong> {testInfo.duration} minutes</p>
            {testInfo.scheduled_time && <p><strong>Scheduled:</strong> {new Date(testInfo.scheduled_time).toLocaleString()}</p>}
          </div>
        )}
        <h1>{phase === 'mcq' ? 'MCQ Test' : 'Coding Test'}</h1>
        <div style={{ marginBottom: '20px' }}>
          <p>Question {currentQuestionIndex + 1} of {questions.length}</p>
        </div>
        
        {phase === 'mcq' ? (
          <div style={{ marginBottom: '30px' }}>
            <p><strong>{currentQuestion.question}</strong></p>
            {currentQuestion.options.map(option => (
              <label key={option} style={{ display: 'block', marginBottom: '10px', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name={`question-${currentQuestion.id}`}
                  value={option}
                  checked={currentAnswer === option}
                  onChange={() => handleChange(option)}
                  style={{ marginRight: '10px' }}
                />
                {option}
              </label>
            ))}
          </div>
        ) : (
          <div style={{ marginBottom: '30px' }}>
            <h2>{currentQuestion.title}</h2>
            <p><strong>Description:</strong> {currentQuestion.description}</p>
            <p><strong>Example:</strong></p>
            <pre style={{ backgroundColor: '#f5f5f5', padding: '10px', borderRadius: '5px' }}>{currentQuestion.example}</pre>
            <div style={{ marginTop: '20px' }}>
              <button 
                onClick={() => {
                  // Store current question info and test URL for the sidebar
                  localStorage.setItem('currentQuestionId', currentQuestion.id.toString());
                  localStorage.setItem('currentQuestionUrl', currentQuestion.url);
                  localStorage.setItem('questionType', 'coding');
                  localStorage.setItem('testUrl', window.location.href);
                  
                  // Navigate to LeetCode in same window
                  window.location.href = currentQuestion.url;
                }}
                style={{
                  padding: '10px 20px',
                  backgroundColor: '#FFA500',
                  color: 'white',
                  border: 'none',
                  borderRadius: '5px',
                  cursor: 'pointer',
                  fontSize: '16px'
                }}
              >
                Solve on LeetCode
              </button>
              <div style={{ marginTop: '10px', fontSize: '14px', color: '#666' }}>
                <a 
                  href={currentQuestion.url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  style={{ color: '#007bff', textDecoration: 'underline' }}
                >
                  Or open directly in new tab
                </a>
              </div>
              <div style={{ marginTop: '10px' }}>
                <label>
                  <input
                    type="checkbox"
                    checked={currentAnswer === 'completed'}
                    onChange={(e) => handleChange(e.target.checked ? 'completed' : '')}
                    style={{ marginRight: '10px' }}
                  />
                  Mark as Completed
                </label>
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button 
            onClick={handlePrev} 
            disabled={currentQuestionIndex === 0 && phase === 'mcq'}
            style={{ 
              padding: '10px 20px', 
              backgroundColor: (currentQuestionIndex === 0 && phase === 'mcq') ? '#ccc' : '#2196F3', 
              color: 'white', 
              border: 'none', 
              borderRadius: '5px', 
              cursor: (currentQuestionIndex === 0 && phase === 'mcq') ? 'not-allowed' : 'pointer' 
            }}
          >
            Prev
          </button>
          
          <button 
            onClick={handleClear} 
            disabled={!currentAnswer}
            style={{ 
              padding: '10px 20px', 
              backgroundColor: !currentAnswer ? '#ccc' : '#FF9800', 
              color: 'white', 
              border: 'none', 
              borderRadius: '5px', 
              cursor: !currentAnswer ? 'not-allowed' : 'pointer' 
            }}
          >
            Clear
          </button>
          
          <button 
            onClick={handleNext} 
            style={{ 
              padding: '10px 20px', 
              backgroundColor: '#4CAF50', 
              color: 'white', 
              border: 'none', 
              borderRadius: '5px', 
              cursor: 'pointer' 
            }}
          >
            {phase === 'mcq' && currentQuestionIndex === mcqQuestions.length - 1 ? 'Start Coding Questions' : 
             currentQuestionIndex === questions.length - 1 ? 'Submit' : 'Next'}
          </button>
          
          <button 
            onClick={handleMarkForReview} 
            style={{ 
              padding: '10px 20px', 
              backgroundColor: isMarked ? '#9C27B0' : '#607D8B', 
              color: 'white', 
              border: 'none', 
              borderRadius: '5px', 
              cursor: 'pointer' 
            }}
          >
            {isMarked ? 'Marked for review' : 'Mark for review'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default Test