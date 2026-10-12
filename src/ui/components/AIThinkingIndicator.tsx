/**
 * AIThinkingIndicator component.
 * Shows "IA pensando..." with animation and elapsed time.
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface AIThinkingIndicatorProps {
  isThinking: boolean;
  thinkingTime: number;
}

export const AIThinkingIndicator: React.FC<AIThinkingIndicatorProps> = ({
  isThinking,
  thinkingTime,
}) => {
  const { t } = useTranslation(['game', 'common']);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!isThinking) {
      setElapsed(0);
      return;
    }

    const interval = setInterval(() => {
      setElapsed(Date.now());
    }, 100);

    return () => clearInterval(interval);
  }, [isThinking]);

  if (!isThinking) return null;

  const displayTime = isThinking ? elapsed : thinkingTime;
  const seconds = Math.floor(displayTime / 1000);
  const millis = Math.floor((displayTime % 1000) / 100);

  return (
    <div className={`ai-thinking-indicator ${isThinking ? 'active' : ''}`}>
      <div className="thinking-dots">
        <span className="dot dot-1">●</span>
        <span className="dot dot-2">●</span>
        <span className="dot dot-3">●</span>
      </div>
      <span className="thinking-text">{t('game:aiThinking')}</span>
      <span className="thinking-time">
        {seconds}.{millis}s
      </span>
    </div>
  );
};
