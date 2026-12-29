import { useEffect, useState } from 'react';
import { Button } from './Button';

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * Плашка офлайна (`SYS-07`, этап 4.1): браузер сам сообщает о потере сети.
 * Полноэкранное состояние — `SystemPage` с кодом `offline`; здесь — короткое
 * напоминание в шапке, чтобы чтение уже загруженного не пропадало.
 */
export function OfflineNotice() {
  const [online, setOnline] = useState(isOnline);

  useEffect(() => {
    // Начальное состояние уже прочитано из `navigator.onLine`: слушаем только события.
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (online) {
    return null;
  }

  return (
    <div
      role="alert"
      className="border-b border-line bg-signal-strong px-4 py-2 text-center text-sm text-paper"
    >
      Нет сети — проверьте подключение.{' '}
      <Button
        variant="arrow"
        size="sm"
        className="text-paper hover:text-paper"
        onClick={() => window.location.reload()}
      >
        Повторить
      </Button>
    </div>
  );
}