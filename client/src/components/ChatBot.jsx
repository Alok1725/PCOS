import { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { MessageCircle, X, Send, Bot, User } from 'lucide-react';
import { api } from '../lib/api';

// Animated typing indicator
const TypingDots = () => (
  <div className="flex items-center gap-1 px-4 py-3" role="status" aria-label="CycleSync AI is typing">
    <Bot className="h-4 w-4 text-primary mr-2 flex-shrink-0" aria-hidden="true" />
    <div className="flex gap-1">
      <span className="w-2 h-2 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
      <span className="w-2 h-2 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
      <span className="w-2 h-2 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  </div>
);

// Page name from path
function getPageName(pathname) {
  if (pathname === '/') return 'Landing Page';
  if (pathname.startsWith('/results')) return 'Assessment Results Page';
  if (pathname === '/dashboard') return 'Dashboard';
  if (pathname === '/upload') return 'Upload Reports Page';
  if (pathname === '/history') return 'Results & History Page';
  if (pathname === '/profile') return 'Profile Page';
  if (pathname === '/community') return 'Community Page';
  if (pathname === '/consult') return 'Consult Page';
  if (pathname === '/login' || pathname === '/signup') return 'Authentication Page';
  return 'CycleSync';
}

// Build a user-aware, context-sensitive greeting
function getGreeting(name, path, hasAssessments, user) {
  if (!user) {
    return `Hi there. Please sign in to chat with CycleSync AI, ask PCOS questions, and get personalized wellness guidance.`;
  }
  const n = name?.split(' ')[0];

  if (path === '/' || path === '/login' || path === '/signup') {
    return `Hi there. I'm your CycleSync wellness assistant. What would you like to know about PCOS or hormonal health?`;
  }

  const hello = n ? `Hi ${n}!` : `Hey there!`;

  const contextMap = {
    '/dashboard': hasAssessments
      ? `${hello} Welcome to your dashboard. Feel free to ask me anything about PCOS management, wellness tips, or how to use any of the features here!`
      : `${hello} Welcome to your dashboard! I see you're just getting started — try uploading your first report to get a personalized health assessment. Ask me anything!`,
    '/upload': `${hello} Ready to upload your reports? I can help explain what types of documents work best — ultrasound scans, blood tests, or both. Just ask!`,
    '/history': `${hello} Looking at your assessment history? I can help you understand trends or compare past results.`,
    '/profile': `${hello} Need help with your profile? Your health information helps the AI provide more accurate screening.`,
    '/results': hasAssessments
      ? `${hello} I can help you understand your screening results — ask me about risk levels, hormone values, or what the recommendations mean!`
      : `${hello} I'm here to help you understand your results. Ask me anything about PCOS screening!`,
    '/consult': `${hello} Looking for a specialist? I can help you understand when to see a gynecologist, endocrinologist, or other specialist for PCOS.`,
    '/community': `${hello} Welcome to the community! Share your experiences or ask me any PCOS-related questions.`,
  };

  return contextMap[path] || `${hello} I'm your CycleSync AI assistant. Ask me anything about PCOS, wellness, or how to use the app!`;
}

// Dynamic quick suggestions based on context
function getQuickSuggestions(path, hasAssessments) {
  if (path === '/dashboard') {
    return hasAssessments
      ? ['What does my risk score mean?', 'Tips for managing PCOS', 'How to improve my health score?', 'Best foods for PCOS?']
      : ['What is PCOS?', 'How does the screening work?', 'What reports should I upload?', 'Common PCOS symptoms'];
  }
  if (path === '/upload') {
    return ['What reports can I upload?', 'What is a USG scan?', 'Which blood tests for PCOS?', 'How does AI analysis work?'];
  }
  if (path === '/results' || path.startsWith('/results')) {
    return ['Explain my risk level', 'What do my hormone values mean?', 'Should I see a doctor?', 'Diet tips for my condition'];
  }
  if (path === '/consult') {
    return ['When should I see a gynecologist?', 'What is an endocrinologist?', 'How to prepare for a PCOS consultation?', 'Questions to ask my doctor'];
  }
  if (path === '/community') {
    return ['Tips for PCOS management', 'Exercise recommendations', 'Mental health with PCOS', 'Success stories inspiration'];
  }
  if (path === '/history') {
    return ['How to read my trends?', 'Is my condition improving?', 'What affects risk score?', 'When to retest?'];
  }
  // Default
  return ['What is PCOS?', 'How can I manage PCOS naturally?', 'What are PCOS symptoms?', 'Diet and exercise tips'];
}

export default function ChatBot() {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [userName, setUserName] = useState('');
  const [hasAssessments, setHasAssessments] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const location = useLocation();
  const prevUserIdRef = useRef(null);

  // Fetch user's name and check if they have assessments
  useEffect(() => {
    if (!user?.id) {
      setUserName('');
      setHasAssessments(false);
      setMessages([]);
      return;
    }

    // If user changed, reset chat
    if (prevUserIdRef.current && prevUserIdRef.current !== user.id) {
      setMessages([]);
      setUserName('');
      setHasAssessments(false);
    }
    prevUserIdRef.current = user.id;

    api.get(`/api/profile/${user.id}`)
      .then(d => setUserName(d?.full_name || ''))
      .catch(() => setUserName(''));

    api.get(`/api/assessments/${user.id}`)
      .then(d => setHasAssessments(Array.isArray(d) && d.length > 0))
      .catch(() => setHasAssessments(false));
  }, [user]);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) setTimeout(() => inputRef.current?.focus(), 400);
  }, [isOpen]);

  const addGreeting = useCallback(() => {
    const path = location.pathname.startsWith('/results') ? '/results' : location.pathname;
    const greeting = getGreeting(userName, path, hasAssessments, user);
    setMessages([{ role: 'assistant', content: greeting }]);
  }, [location.pathname, userName, hasAssessments, user]);

  const handleOpen = () => {
    setIsAnimating(true);
    setIsOpen(true);
    if (messages.length === 0) addGreeting();
    setTimeout(() => setIsAnimating(false), 500);
  };

  const handleClose = () => {
    setIsAnimating(true);
    setTimeout(() => {
      setIsOpen(false);
      setIsAnimating(false);
    }, 300);
  };

  const sendMessage = async (text) => {
    const trimmed = (text || input).trim();
    if (!trimmed || isTyping) return;

    if (!user) {
      setMessages(prev => [
        ...prev,
        { role: 'user', content: trimmed },
        {
          role: 'assistant',
          content: 'Please log in or create an account to chat with CycleSync AI.'
        }
      ]);
      setInput('');
      return;
    }

    const userMsg = { role: 'user', content: trimmed };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    try {
      const pageContext = `Page: ${getPageName(location.pathname)}\nUser Name: ${userName || 'Not set yet'}\nHas previous assessments: ${hasAssessments ? 'Yes' : 'No'}`;

      const res = await api.post('/api/chat', {
        message: trimmed,
        pageContext,
        userName: userName || null,
        chatHistory: messages.slice(-20),
      });

      if (res?.reply) {
        setMessages(prev => [...prev, { role: 'assistant', content: res.reply }]);
      } else {
        throw new Error('No reply received from server');
      }
    } catch (err) {
      console.error('Chat error:', err);
      // Show the server's message for things like rate limits (429) or a too-long
      // message (400); a network failure gets the generic connection message.
      const serverMsg = err?.status && err.status < 500 ? err.message : '';
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: serverMsg || "I'm having trouble connecting right now. Please try again in a moment."
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Dynamic suggestions based on current page
  const path = location.pathname.startsWith('/results') ? '/results' : location.pathname;
  const quickActions = getQuickSuggestions(path, hasAssessments);

  return (
    <div className="chatbot-widget fixed bottom-20 right-4 z-[9999] md:bottom-6 md:right-6">
      {/* Chat panel */}
      <div
        id="cyclesync-chat-panel"
        role="dialog"
        aria-label="CycleSync AI chat"
        inert={!isOpen}
        className={`
          absolute bottom-16 right-0 w-[calc(100vw-2rem)] max-w-[380px] max-h-[min(520px,calc(100dvh-10rem))]
          surface-raised rounded-xl
          flex flex-col overflow-hidden
          transition-all duration-200 ease-out origin-bottom-right
          ${isOpen && !isAnimating ? 'scale-100 opacity-100 translate-y-0' : ''}
          ${isOpen && isAnimating ? 'scale-95 opacity-0 translate-y-2' : ''}
          ${!isOpen && isAnimating ? 'scale-95 opacity-0 translate-y-2' : ''}
          ${!isOpen && !isAnimating ? 'scale-0 opacity-0 pointer-events-none' : ''}
        `}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-secondary rounded-full flex items-center justify-center">
              <Bot className="h-5 w-5 text-primary" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-foreground font-semibold text-sm">CycleSync AI</h3>
              <p className="text-muted-foreground text-xs">Your wellness companion</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close chat"
            className="w-10 h-10 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground flex items-center justify-center transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Messages */}
        <div
          className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px] max-h-[320px] bg-background"
          aria-live="polite"
        >
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              style={{ animation: `chatSlideIn 0.2s ease-out both` }}
            >
              {msg.role === 'assistant' && (
                <div className="w-7 h-7 rounded-full bg-secondary flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Bot className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                </div>
              )}
              <div
                className={`
                  max-w-[80%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed
                  ${msg.role === 'user'
                    ? 'bg-primary text-primary-foreground rounded-br-sm'
                    : 'bg-card text-foreground border border-border rounded-bl-sm'
                  }
                `}
              >
                <span className="sr-only">{msg.role === 'user' ? 'You: ' : 'CycleSync AI: '}</span>
                {msg.content}
              </div>
              {msg.role === 'user' && (
                <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
                  <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                </div>
              )}
            </div>
          ))}

          {isTyping && <TypingDots />}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick actions, always visible, change per page */}
        {!isTyping && (
          <div className="px-4 py-2.5 flex flex-wrap gap-1.5 border-t border-border">
            {quickActions.map((action, i) => (
              <button
                type="button"
                key={`${path}-${i}`}
                onClick={() => sendMessage(action)}
                className="text-xs min-h-[32px] px-3 py-1.5 rounded-full bg-secondary text-secondary-foreground hover:bg-secondary/70 transition-colors font-medium"
              >
                {action}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="p-3 border-t border-border flex-shrink-0">
          <div className="flex items-center gap-2 bg-background rounded-md px-3 py-1 border border-input focus-within:ring-2 focus-within:ring-ring transition-shadow">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about PCOS, wellness..."
              aria-label="Message CycleSync AI"
              maxLength={2000}
              disabled={isTyping}
              className="flex-1 bg-transparent text-sm py-2 outline-none focus-visible:outline-none placeholder:text-muted-foreground text-foreground disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={!input.trim() || isTyping}
              aria-label="Send message"
              className="w-9 h-9 rounded-md bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 transition-colors flex-shrink-0"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-muted-foreground text-center mt-2">
            AI wellness assistant. Not medical advice.
          </p>
        </div>
      </div>

      {/* Floating action button */}
      <button
        type="button"
        onClick={isOpen ? handleClose : handleOpen}
        aria-label={isOpen ? 'Close chat' : 'Chat with CycleSync AI'}
        aria-expanded={isOpen}
        aria-controls="cyclesync-chat-panel"
        title={isOpen ? 'Close chat' : 'Chat with CycleSync AI'}
        className="w-12 h-12 md:w-14 md:h-14 rounded-full shadow-raised flex items-center justify-center bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
      >
        {isOpen ? (
          <X className="h-6 w-6" aria-hidden="true" />
        ) : (
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
