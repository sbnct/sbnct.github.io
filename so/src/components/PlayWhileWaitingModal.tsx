import React, { useEffect, useState } from 'react';
import { ArrowLeft, RotateCcw, X } from 'lucide-react';
import { ModalPortal, useModalPresence } from './ModalPortal';

type Game = 'number' | 'memory' | 'clicker';

const MEMORY_PHOTOS = [
  'photo-1470770841072-f978cf4d019e',
  'photo-1500530855697-b586d89ba3ee',
  'photo-1518837695005-2083093ee35b',
  'photo-1506744038136-46273834b3fb',
  'photo-1472214103451-9374bd1c798e',
  'photo-1441974231531-c6227db76b6e',
  'photo-1469474968028-56623f02e42e',
  'photo-1470252649378-9c29740c9fa8',
];

const shuffle = <T,>(items: T[]): T[] => {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

interface PlayWhileWaitingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PlayWhileWaitingModal: React.FC<PlayWhileWaitingModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [game, setGame] = useState<Game | null>(null);
  const { shouldRender, isClosing } = useModalPresence(isOpen);

  useEffect(() => {
    if (!isOpen) {
      setGame(null);
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!shouldRender) return null;

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm ${
          isClosing ? 'animate-modal-backdrop-out' : 'animate-modal-backdrop'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Play while waiting"
        onClick={onClose}
      >
        <div
          className={`w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-black/[0.08] bg-white p-5 shadow-2xl sm:p-7 ${
            isClosing ? 'animate-modal-pop-out' : 'animate-modal-pop'
          }`}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {game && (
                <button
                  type="button"
                  onClick={() => setGame(null)}
                  aria-label="Back to games"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#525252] transition-colors hover:bg-[#F5F5F7]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <h2 className="text-lg font-semibold tracking-tight text-[#0A0A0A]">
                {game ? 'Play a game' : 'Play while you wait'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close games"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#525252] transition-colors hover:bg-[#F5F5F7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!game ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {([
                ['number', 'Guess the Number', 'Find the number from 1 to 100.'],
                ['memory', 'Photo Memory', 'Match pairs of Unsplash photos.'],
                ['clicker', 'StartOrigin Clicker', 'How many logo clicks can you get?'],
              ] as const).map(([id, title, description]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGame(id)}
                  className="min-h-28 rounded-2xl border border-black/[0.08] bg-[#FAFAFA] p-4 text-left transition-colors hover:border-black/20 hover:bg-[#F5F5F7]"
                >
                  <span className="block text-sm font-semibold text-[#0A0A0A]">
                    {title}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-[#737373]">
                    {description}
                  </span>
                </button>
              ))}
            </div>
          ) : game === 'number' ? (
            <GuessNumberGame />
          ) : game === 'memory' ? (
            <MemoryGame />
          ) : (
            <ClickerGame />
          )}
        </div>
      </div>
    </ModalPortal>
  );
};

const GuessNumberGame: React.FC = () => {
  const [target, setTarget] = useState(() => Math.floor(Math.random() * 100) + 1);
  const [guess, setGuess] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [message, setMessage] = useState('Enter a number from 1 to 100.');
  const [won, setWon] = useState(false);

  const reset = () => {
    setTarget(Math.floor(Math.random() * 100) + 1);
    setGuess('');
    setAttempts(0);
    setMessage('Enter a number from 1 to 100.');
    setWon(false);
  };

  const submitGuess = (event: React.FormEvent) => {
    event.preventDefault();
    const number = Number(guess);
    if (!Number.isInteger(number) || number < 1 || number > 100) {
      setMessage('Please enter a whole number between 1 and 100.');
      return;
    }
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);
    if (number === target) {
      setWon(true);
      setMessage(`You got it in ${nextAttempts} ${nextAttempts === 1 ? 'guess' : 'guesses'}!`);
    } else {
      setMessage(number < target ? 'Too low — try again!' : 'Too high — try again!');
    }
    setGuess('');
  };

  return (
    <form onSubmit={submitGuess} className="space-y-4">
      <p className="text-sm text-[#525252]">{message}</p>
      {!won && (
        <div className="flex gap-2">
          <input
            type="number"
            min="1"
            max="100"
            step="1"
            value={guess}
            onChange={(event) => setGuess(event.target.value)}
            aria-label="Your guess"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-black/[0.12] bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#0A0A0A]"
          />
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-[#0A0A0A] px-4 text-sm font-medium text-white hover:bg-black/85"
          >
            Guess
          </button>
        </div>
      )}
      <div className="flex items-center justify-between text-xs text-[#737373]">
        <span>Guesses: {attempts}</span>
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New game
        </button>
      </div>
    </form>
  );
};

interface MemoryCard {
  id: number;
  photo: string;
}

const createMemoryCards = (): MemoryCard[] =>
  shuffle(
    shuffle(MEMORY_PHOTOS)
      .slice(0, 4)
      .flatMap((photo, index) => [
        { id: index * 2, photo },
        { id: index * 2 + 1, photo },
      ])
  );

const MemoryGame: React.FC = () => {
  const [cards, setCards] = useState(createMemoryCards);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [matchedIds, setMatchedIds] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);

  useEffect(() => {
    if (selectedIds.length !== 2) return;
    const [first, second] = selectedIds.map((id) =>
      cards.find((card) => card.id === id)
    );
    if (first?.photo === second?.photo) return;
    const timeout = window.setTimeout(() => setSelectedIds([]), 850);
    return () => window.clearTimeout(timeout);
  }, [cards, selectedIds]);

  const selectCard = (card: MemoryCard) => {
    if (
      selectedIds.length === 2 ||
      selectedIds.includes(card.id) ||
      matchedIds.includes(card.id)
    ) {
      return;
    }
    const nextSelected = [...selectedIds, card.id];
    setSelectedIds(nextSelected);
    if (nextSelected.length === 2) {
      setMoves((current) => current + 1);
      const [first, second] = nextSelected.map((id) =>
        cards.find((candidate) => candidate.id === id)
      );
      if (first?.photo === second?.photo) {
        setMatchedIds((current) => [...current, ...nextSelected]);
        setSelectedIds([]);
      }
    }
  };

  const reset = () => {
    setCards(createMemoryCards());
    setSelectedIds([]);
    setMatchedIds([]);
    setMoves(0);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2">
        {cards.map((card) => {
          const revealed = selectedIds.includes(card.id) || matchedIds.includes(card.id);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => selectCard(card)}
              aria-label={revealed ? 'Revealed photo card' : 'Reveal photo card'}
              aria-pressed={revealed}
              className="aspect-square overflow-hidden rounded-xl border border-black/[0.08] bg-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-black/40"
            >
              {revealed ? (
                <img
                  src={`https://images.unsplash.com/${card.photo}?auto=format&fit=crop&w=240&q=80`}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xl font-semibold text-[#A3A3A3]">?</span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs text-[#737373]">
        <span>
          Moves: {moves} · Pairs: {matchedIds.length / 2} / 4
        </span>
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-medium text-[#0A0A0A] hover:bg-[#F5F5F7]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Shuffle
        </button>
      </div>
      {matchedIds.length === cards.length && (
        <p className="text-sm font-medium text-[#0A0A0A]">All pairs matched!</p>
      )}
    </div>
  );
};

const ClickerGame: React.FC = () => {
  const [clicks, setClicks] = useState(0);
  return (
    <div className="flex flex-col items-center gap-4 py-2">
      <p className="text-sm text-[#525252]">Click the StartOrigin logo!</p>
      <button
        type="button"
        onClick={() => setClicks((current) => current + 1)}
        aria-label="Click the StartOrigin logo"
        className="rounded-3xl transition-transform active:scale-95"
      >
        <img
          src="https://startorigin00.vercel.app/icon.svg"
          alt="StartOrigin"
          className="h-28 w-28"
        />
      </button>
      <p className="text-sm font-semibold tabular-nums text-[#0A0A0A]">
        {clicks} {clicks === 1 ? 'click' : 'clicks'}
      </p>
      <button
        type="button"
        onClick={() => setClicks(0)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#525252] hover:bg-[#F5F5F7]"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Reset
      </button>
    </div>
  );
};
