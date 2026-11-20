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
  const [muted, setMuted] = useState<boolean>(() => {
    try { return localStorage.getItem('enroque:chatMuted') === '1'; } catch { return false; }
  });
  const toggleMute = () => {
    setMuted(prev => {
      const next = !prev;
      try { localStorage.setItem('enroque:chatMuted', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  };
  const quickKeys = ['quick1', 'quick2', 'quick3', 'quick4'];
  const sendQuick = (text: string) => {
    if (!gameId) return;
    socketService.sendChat(gameId, text, myUsername);
  };
  const visibleMessages = muted ? messages.filter(m => m.isOwn) : messages;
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
        <button
          type="button"
          className="chat-close-btn"
          style={{ fontSize: 0, display: 'inline-flex', alignItems: 'center', marginLeft: 'auto', marginRight: 4, opacity: muted ? 1 : 0.7 }}
          onClick={toggleMute}
          title={muted ? t('chat:unmute') : t('chat:mute')}
          aria-label={muted ? t('chat:unmute') : t('chat:mute')}
          aria-pressed={muted}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            {muted ? (<><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" /></>) : (<path d="M15.5 8.5a5 5 0 0 1 0 7" />)}
          </svg>
        </button>
        <button className="chat-close-btn" onClick={onToggle} aria-label={t('chat:close')}>
          &times;
        </button>
      </div>

      <div className="chat-messages">
        {muted && <p className="chat-empty">{t('chat:mutedNotice')}</p>}
        {visibleMessages.length === 0 && !muted && (
          <p className="chat-empty">{t('chat:emptyMessage')}</p>
        )}
        {visibleMessages.map((msg, i) => (
          <div key={i} className={`chat-message ${msg.isOwn ? 'chat-message-own' : 'chat-message-other'}`}>
            <span className="chat-message-author">{msg.username}</span>
            <span className="chat-message-time">{formatTime(new Date(msg.timestamp))}</span>
            <p className="chat-message-text">{msg.message}</p>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      <div className="chat-quick" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '6px 10px 0' }}>
        {quickKeys.map(k => (
          <button
            key={k}
            type="button"
            className="chat-quick-chip"
            style={{ padding: '3px 10px', borderRadius: 999, border: '1px solid currentColor', background: 'transparent', color: 'inherit', fontSize: 12, cursor: 'pointer', opacity: 0.85 }}
            onClick={() => sendQuick(t(`chat:${k}`))}
          >
            {t(`chat:${k}`)}
          </button>
        ))}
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
        <button type="submit" className="chat-send-btn" disabled={!input.trim()} aria-label={t('chat:send', { defaultValue: 'Enviar' })}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </form>
    </div>
  );
};
