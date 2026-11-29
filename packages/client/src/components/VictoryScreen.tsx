import { motion } from 'framer-motion';
import { themeForSide } from '../theme/players.js';

interface VictoryProps {
  winnerSide: number;
  winnerName: string;
  youWon: boolean;
  onLeave: () => void;
}

export function VictoryScreen({ winnerSide, winnerName, youWon, onLeave }: VictoryProps) {
  const theme = themeForSide(winnerSide);
  return (
    <motion.div
      className="victory-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        className="panel victory-panel"
        initial={{ scale: 0.7, y: 30 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 220, damping: 18 }}
      >
        <img src={theme.img} alt={theme.name} className="victory-pawn" />
        <h1>{youWon ? 'Você venceu! 🎉' : 'Fim de jogo'}</h1>
        <p>
          {winnerName} ({theme.name}) levou os 4 peões para casa.
        </p>
        <button className="btn" onClick={onLeave}>
          Voltar ao lobby
        </button>
      </motion.div>
    </motion.div>
  );
}
