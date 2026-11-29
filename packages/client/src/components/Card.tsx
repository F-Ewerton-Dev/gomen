import { motion } from 'framer-motion';
import type { CardValue } from '@gomen/engine';
import { artFor, cardTextFor } from '../cards/cardText.js';

interface CardProps {
  value?: CardValue | null;
  faceUp?: boolean;
  width?: number; // px
}

/**
 * Carta em camadas (seção 7): a arte (sem texto) fica por baixo; o número de
 * canto, o número grande e o texto de efeito são desenhados por código.
 * As zonas foram calibradas na arte real bg/front.png (1024×1536).
 */
export function Card({ value, faceUp = true, width = 200 }: CardProps) {
  const text = value != null ? cardTextFor(value) : null;

  return (
    <div className="card-flip" style={{ width, aspectRatio: '1024 / 1536' }}>
      <motion.div
        className="card-flip-inner"
        animate={{ rotateY: faceUp ? 0 : 180 }}
        transition={{ duration: 0.45 }}
      >
        {/* Frente */}
        <div className="card-face card-front">
          {value != null && (
            <>
              <img className="card-art" src={artFor(value)} alt="" draggable={false} />
              <span className="card-corner tl">{text!.label}</span>
              <span className="card-big">{text!.label}</span>
              <p className="card-effect">{text!.effect}</p>
              <span className="card-corner br">{text!.label}</span>
            </>
          )}
        </div>
        {/* Verso */}
        <div className="card-face card-back">
          <img src="/assets/ui/logo.png" alt="Gomen" />
        </div>
      </motion.div>
    </div>
  );
}
