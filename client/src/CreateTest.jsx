import { useState, useEffect } from 'react'
import axios from 'axios'

function CreateTest() {
  // Ensure auth token is set on axios defaults
  useEffect(() => {
    const token = localStorage.getItem('token')
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`
    }
  }, [])
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    type: 'both', // 'mcq', 'coding', 'both'
    questions: [],
    duration: 60,
    scheduled_time: '',
    extension_config: {
      allowCopyPaste: false,
      allowRightClick: false,
      disableDevTools: true,
      fullscreenMode: true
    }
  })
  const [availableQuestions, setAvailableQuestions] = useState({ mcq: [], coding: [] })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [createdTestUrl, setCreatedTestUrl] = useState('')

  useEffect(() => {
    // Fetch available questions
    const fetchQuestions = async () => {
      try {
        const response = await axios.get('/api/questions')
        setAvailableQuestions(response.data)
      } catch (error) {
        console.error('Error fetching questions:', error)
      }
    }
    fetchQuestions()
  }, [])

  const handleInputChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
  }

  const handleExtensionConfigChange = (e) => {
    const { name, checked } = e.target
    setFormData(prev => ({
      ...prev,
      extension_config: {
        ...prev.extension_config,
        [name]: checked
      }
    }))
  }

  const handleQuestionToggle = (questionId) => {
    setFormData(prev => ({
      ...prev,
      questions: prev.questions.includes(questionId)
        ? prev.questions.filter(id => id !== questionId)
        : [...prev.questions, questionId]
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')
    setCreatedTestUrl('')

    try {
      const response = await axios.post('/api/tests', formData)
      setMessage('Test created successfully!')
      setCreatedTestUrl(`${window.location.origin}/test/${response.data.id}`)
    } catch (error) {
      setMessage(error.response?.data?.error || 'Error creating test')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', padding: '20px' }}>
      <h1>Create New Test</h1>
      
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: '20px' }}>
          <label>Test Name:</label>
          <input
            type="text"
            name="name"
            value={formData.name}
            onChange={handleInputChange}
            required
            style={{ width: '100%', padding: '8px', marginTop: '5px' }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label>Description:</label>
          <textarea
            name="description"
            value={formData.description}
            onChange={handleInputChange}
            rows="3"
            style={{ width: '100%', padding: '8px', marginTop: '5px' }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label>Test Type:</label>
          <select
            name="type"
            value={formData.type}
            onChange={handleInputChange}
            style={{ width: '100%', padding: '8px', marginTop: '5px' }}
          >
            <option value="mcq">MCQ Questions Only</option>
            <option value="coding">Coding Questions Only</option>
            <option value="both">Both MCQ and Coding</option>
          </select>
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label>Duration (minutes):</label>
          <input
            type="number"
            name="duration"
            value={formData.duration}
            onChange={handleInputChange}
            min="1"
            required
            style={{ width: '100%', padding: '8px', marginTop: '5px' }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label>Scheduled Time:</label>
          <input
            type="datetime-local"
            name="scheduled_time"
            value={formData.scheduled_time}
            onChange={handleInputChange}
            style={{ width: '100%', padding: '8px', marginTop: '5px' }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <h3>Select Questions</h3>
          
          {(formData.type === 'mcq' || formData.type === 'both') && (
            <div>
              <h4>MCQ Questions</h4>
              {availableQuestions.mcq.map(q => (
                <div key={q.id} style={{ marginBottom: '10px' }}>
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.questions.includes(q.id)}
                      onChange={() => handleQuestionToggle(q.id)}
                    />
                    {q.question}
                  </label>
                </div>
              ))}
            </div>
          )}

          {(formData.type === 'coding' || formData.type === 'both') && (
            <div>
              <h4>Coding Questions</h4>
              {availableQuestions.coding.map(q => (
                <div key={q.id} style={{ marginBottom: '10px' }}>
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.questions.includes(q.id)}
                      onChange={() => handleQuestionToggle(q.id)}
                    />
                    {q.title}
                  </label>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ marginBottom: '20px' }}>
          <h3>Extension Configuration</h3>
          <div>
            <label>
              <input
                type="checkbox"
                name="allowCopyPaste"
                checked={formData.extension_config.allowCopyPaste}
                onChange={handleExtensionConfigChange}
              />
              Allow Copy/Paste
            </label>
          </div>
          <div>
            <label>
              <input
                type="checkbox"
                name="allowRightClick"
                checked={formData.extension_config.allowRightClick}
                onChange={handleExtensionConfigChange}
              />
              Allow Right Click
            </label>
          </div>
          <div>
            <label>
              <input
                type="checkbox"
                name="disableDevTools"
                checked={formData.extension_config.disableDevTools}
                onChange={handleExtensionConfigChange}
              />
              Disable Developer Tools
            </label>
          </div>
          <div>
            <label>
              <input
                type="checkbox"
                name="fullscreenMode"
                checked={formData.extension_config.fullscreenMode}
                onChange={handleExtensionConfigChange}
              />
              Force Fullscreen Mode
            </label>
          </div>
        </div>

        <button 
          type="submit" 
          disabled={loading}
          style={{ padding: '10px 20px', backgroundColor: '#007bff', color: 'white', border: 'none', borderRadius: '4px' }}
        >
          {loading ? 'Creating...' : 'Create Test'}
        </button>
      </form>

      {message && (
        <div style={{ marginTop: '20px', padding: '10px', backgroundColor: message.includes('success') ? '#d4edda' : '#f8d7da', color: message.includes('success') ? '#155724' : '#721c24' }}>
          {message}
        </div>
      )}

      {createdTestUrl && (
        <div style={{ marginTop: '20px', padding: '10px', backgroundColor: '#d1ecf1', color: '#0c5460' }}>
          <strong>Test URL:</strong> <a href={createdTestUrl} target="_blank" rel="noopener noreferrer">{createdTestUrl}</a>
        </div>
      )}
    </div>
  )
}

export default CreateTest