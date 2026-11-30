import { useState } from 'react';
import type { HouseRules } from '../types';
import { HouseRulesPanel } from './HouseRulesPanel';
import './Home.css';

const DEFAULT_RULES: HouseRules = {
  stacking: false,
  jumpIn: false,
  sevenZero: false,
  drawUntilPlayable: false,
  challengeWildDraw4: true,
};

export function Home({
  onCreate,
  onJoin,
}: {
  onCreate: (name: string, houseRules: Partial<HouseRules>) => void;
  onJoin: (code: string, name: string) => void;
}) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [rules, setRules] = useState<HouseRules>(DEFAULT_RULES);

  return (
    <div className="home">
      <h1 className="home__title">
        <span className="home__title-tile">UNO</span>
      </h1>
      <p className="home__subtitle">Play Uno online with friends — real cards, real house rules.</p>

      <div className="home__card">
        <div className="home__tabs">
          <button className={tab === 'create' ? 'is-active' : ''} aria-pressed={tab === 'create'} onClick={() => setTab('create')}>
            Create game
          </button>
          <button className={tab === 'join' ? 'is-active' : ''} aria-pressed={tab === 'join'} onClick={() => setTab('join')}>
            Join game
          </button>
        </div>

        <label className="home__field">
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="e.g. Abhi" />
        </label>

        {tab === 'create' ? (
          <>
            <h3 className="home__section-title">House rules</h3>
            <HouseRulesPanel houseRules={rules} editable onChange={(patch) => setRules((r) => ({ ...r, ...patch }))} />
            <button className="home__cta" disabled={!name.trim()} onClick={() => onCreate(name.trim(), rules)}>
              Create room
            </button>
          </>
        ) : (
          <>
            <label className="home__field">
              Room code
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="e.g. AB3XQ"
                className="home__code-input"
              />
            </label>
            <button className="home__cta" disabled={!name.trim() || !joinCode.trim()} onClick={() => onJoin(joinCode.trim(), name.trim())}>
              Join room
            </button>
          </>
        )}
      </div>
    </div>
  );
}
