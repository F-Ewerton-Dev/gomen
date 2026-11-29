import { useEffect, useRef } from 'react';
import { prettify } from '../lib/names.js';

export function GameLog({ log }: { log: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: 'smooth' });
  }, [log.length]);

  return (
    <div className="game-log" ref={ref}>
      {log.slice(-40).map((line, i) => (
        <div key={i} className="log-line">
          {prettify(line)}
        </div>
      ))}
    </div>
  );
}
