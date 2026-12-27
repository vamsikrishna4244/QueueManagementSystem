import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, MessageCircle, Send, X } from 'lucide-react';
import api, { getApiErrorMessage } from '../services/api.js';

const INITIAL_SUGGESTIONS = [
  'My active token',
  'Available services',
  'Clinic hours & holidays',
  'Check staff availability',
  'How to reschedule?',
];

// Safely renders **bold** segments and line breaks without dangerouslySetInnerHTML
function RichText({ text }) {
  const lines = String(text || '').split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={lineIdx} className={line === '' ? 'mt-2' : ''}>
        {parts.map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
          }
          return <span key={i}>{part}</span>;
        })}
      </div>
    );
  });
}

export default function CustomerChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'bot',
      text: "Hi! I'm **QueuePilot Assistant**. Ask me about your active token, wait time, available services, staff leave status, clinic hours, or appointment history.",
      suggestions: INITIAL_SUGGESTIONS,
      link: null,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, sending]);

  const sendMessage = async (textOverride) => {
    const clean = String(textOverride ?? input).trim();
    if (!clean || sending) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const { data } = await api.post('/chat', { message: clean });
      const payload = data.data;
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          text: payload.reply,
          suggestions: payload.suggestions || [],
          link: payload.link || null,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'bot',
          text: getApiErrorMessage(err, 'Sorry, I could not reach the assistant right now. Please try again.'),
          suggestions: INITIAL_SUGGESTIONS,
          link: null,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage();
  };

  return (
    <div
      style={{
        position: 'fixed',
        right: '20px',
        bottom: '20px',
        zIndex: 1055,
      }}
    >
      {open && (
        <div
          className="qp-card shadow-lg d-flex flex-column overflow-hidden mb-2"
          style={{
            width: '360px',
            maxWidth: 'calc(100vw - 32px)',
            height: '490px',
            maxHeight: '72vh',
          }}
          role="dialog"
          aria-label="QueuePilot Customer Assistant"
        >
          {/* Header */}
          <div
            className="px-3 py-2 text-white d-flex align-items-center justify-content-between"
            style={{ background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)' }}
          >
            <div className="d-flex align-items-center gap-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center"
                style={{ width: 32, height: 32, backgroundColor: 'rgba(255,255,255,0.2)' }}
              >
                <Bot size={18} />
              </div>
              <div>
                <div className="fw-bold small lh-sm">QueuePilot Assistant</div>
                <div style={{ fontSize: '0.7rem', opacity: 0.9 }}>
                  Live queue & booking help
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm text-white p-1 border-0"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
            >
              <X size={18} />
            </button>
          </div>

          {/* Messages */}
          <div
            className="flex-grow-1 p-3 d-flex flex-column gap-2"
            style={{ overflowY: 'auto', backgroundColor: '#f8fafc' }}
          >
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastBot = !isUser && idx === messages.length - 1;
              return (
                <div
                  key={msg.id}
                  className={`d-flex flex-column ${isUser ? 'align-items-end' : 'align-items-start'}`}
                >
                  <div
                    className={`rounded-3 px-3 py-2 small shadow-sm ${
                      isUser ? 'text-white' : 'bg-white text-dark border'
                    }`}
                    style={{
                      maxWidth: '88%',
                      backgroundColor: isUser ? '#2563eb' : undefined,
                      lineHeight: 1.45,
                    }}
                  >
                    <RichText text={msg.text} />
                    {msg.link && (
                      <div className="mt-2 pt-2 border-top">
                        <Link
                          to={msg.link.to}
                          onClick={() => setOpen(false)}
                          className="btn btn-outline-primary btn-sm py-0 px-2"
                          style={{ fontSize: '0.75rem' }}
                        >
                          {msg.link.label} →
                        </Link>
                      </div>
                    )}
                  </div>

                  {isLastBot && msg.suggestions?.length > 0 && !sending && (
                    <div className="d-flex flex-wrap gap-1 mt-2">
                      {msg.suggestions.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          className="btn btn-light border rounded-pill py-0 px-2 text-primary"
                          style={{ fontSize: '0.72rem' }}
                          onClick={() => sendMessage(chip)}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="align-self-start bg-white border rounded-3 px-3 py-2 small text-secondary">
                Checking live queue data...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="p-2 bg-white border-top d-flex gap-2">
            <input
              type="text"
              className="form-control form-control-sm"
              placeholder="Ask about tokens, services, hours..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={400}
              disabled={sending}
            />
            <button
              type="submit"
              className="btn qp-btn-primary btn-sm d-inline-flex align-items-center justify-content-center"
              disabled={!input.trim() || sending}
              aria-label="Send message"
            >
              <Send size={15} />
            </button>
          </form>
        </div>
      )}

      <div className="d-flex justify-content-end">
        <button
          type="button"
          className="btn qp-btn-primary rounded-pill shadow-lg d-inline-flex align-items-center gap-2 px-3 py-2"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Close help chat' : 'Open help chat'}
        >
          {open ? <X size={18} /> : <MessageCircle size={18} />}
          <span className="small fw-semibold">{open ? 'Close' : 'Ask QueuePilot'}</span>
        </button>
      </div>
    </div>
  );
}
