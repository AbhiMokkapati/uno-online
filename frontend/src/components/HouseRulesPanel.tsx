import type { HouseRules } from '../types';
import './HouseRulesPanel.css';

const RULE_INFO: { key: keyof HouseRules; label: string; description: string }[] = [
  { key: 'stacking', label: 'Stacking +2 / +4', description: 'Draw 2 can be played on Draw 2 (and Wild +4 on Wild +4), passing the stack along.' },
  { key: 'jumpIn', label: 'Jump-in', description: 'Any player can play an identical card out of turn.' },
  { key: 'sevenZero', label: '7-0 rule', description: 'Playing a 7 swaps hands with someone; playing a 0 rotates everyone’s hand.' },
  { key: 'drawUntilPlayable', label: 'Draw until playable', description: 'Instead of drawing one card and passing, keep drawing until you get a playable card.' },
  { key: 'challengeWildDraw4', label: 'Allow +4 challenges', description: 'The next player may challenge a Wild Draw 4 if they suspect it was played illegally.' },
];

export function HouseRulesPanel({
  houseRules,
  editable,
  onChange,
}: {
  houseRules: HouseRules;
  editable: boolean;
  onChange?: (rules: Partial<HouseRules>) => void;
}) {
  return (
    <div className="house-rules">
      {RULE_INFO.map((rule) => (
        <label key={rule.key} className={`house-rules__row ${editable ? '' : 'is-readonly'}`}>
          <input
            type="checkbox"
            checked={houseRules[rule.key]}
            disabled={!editable}
            onChange={(e) => onChange?.({ [rule.key]: e.target.checked })}
          />
          <span>
            <strong>{rule.label}</strong>
            <small>{rule.description}</small>
          </span>
        </label>
      ))}
    </div>
  );
}
