import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { socketService } from '../../services/socketService';

interface ChatMessage {
  username: string;
  message: string;
  timestamp: Date;
  isOwn: boolean;
}

interface GameChatProps {
  gameId: string;
  myUsername: string;
  isOpen: boolean;
  onToggle: () => void;
}

export const GameChat: React.FC<GameChatProps> = ({ gameId, myUsername, isOpen, onToggle }) => {
  const { t, i18n } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load chat history when opening
  useEffect(() => {
    if (isOpen) {
      loadChatHistory();
      inputRef.current?.focus();
    }
  }, [isOpen, gameId]);

  const loadChatHistory = async () => {
    try {
      const res = await fetch(`/api/rooms/${gameId}/chat`);
      if (res.ok) {
        const data = await res.json();
        setMessages(data.map((m: any) => ({
          username: m.username,
          message: m.message,
          timestamp: new Date(m.timestamp),
          isOwn: m.username === myUsername,
        })));
      }
    } catch (err) {
      console.error('Error loading chat history:', err);
    }
  };

  // Listen for incoming messages
  useEffect(() => {
    if (!gameId) return;

    const handler = (data: any) => {
      if (data.gameId !== gameId) return;
      setMessages(prev => [...prev, {
        username: data.username,
        message: data.message,
        timestamp: new Date(data.timestamp),
        isOwn: data.username === myUsername,
      }]);
    };

    socketService.on('game:chat', handler);
    return () => { socketService.off('game:chat', handler); };
  }, [gameId, myUsername]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !gameId) return;

    socketService.sendChat(gameId, trimmed, myUsername);

    setInput('');
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
  };

  if (!isOpen) {
    return (
      <button
        className="chat-toggle-btn"
        onClick={onToggle}
        title={t('chat:title')}
        aria-label={t('chat:open')}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span className="chat-toggle-label">{t('chat:title')}</span>
      </button>
    );
  }

  return (
    <div className="game-chat-panel">
      <div className="chat-header">
        <h3 className="chat-header-title">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          {t('chat:label')}
        </h3>
        <button className="chat-close-btn" onClick={onToggle} aria-label={t('chat:close')}>
          &times;
        </button>
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <p className="chat-empty">{t('chat:emptyMessage')}</p>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={`chat-message ${msg.isOwn ? 'chat-message-own' : 'chat-message-other'}`}>
            <span className="chat-message-author">{msg.username}</span>
            <span className="chat-message-time">{formatTime(new Date(msg.timestamp))}</span>
            <p className="chat-message-text">{msg.message}</p>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <form className="chat-input-form" onSubmit={sendMessage}>
        <input
          ref={inputRef}
          type="text"
          className="chat-input"
          placeholder={t('chat:placeholder')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={500}
        />
        <button type="submit" className="chat-send-btn" disabled={!input.trim()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </form>
    </div>
  );
};
