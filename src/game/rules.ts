export type Strictness = 'relaxed' | 'standard' | 'strict' | 'zero';

export interface RuleSet {
  id: Strictness;
  label: string;
  tag: string;
  bars: number;
  summary: string;
  /** Race track-limit cuts allowed before a penalty (warnings). */
  trackWarnLimit: number;
  /** Seconds added for each track-limits penalty. 0 = warnings only. */
  trackPenalty: number;
  /** Off-track cuts that delete a qualifying lap. */
  qualiCuts: number;
  /** First contact is only a warning (second contact is penalised). */
  collisionFirstWarning: boolean;
  collisionPenalty: number;
  heavyCollisionPenalty: number;
  /** Closing speed (m/s) that counts as a contact worth investigating. */
  contactThreshold: number;
  falseStartPenalty: number;
  /** Seconds a lapped car may ignore blue flags before a penalty. */
  blueFlagGrace: number;
  blueFlagPenalty: number;
  unsafeReleasePenalty: number;
}

export const STRICTNESS_ORDER: Strictness[] = ['relaxed', 'standard', 'strict', 'zero'];

export const RULES: Record<Strictness, RuleSet> = {
  relaxed: {
    id: 'relaxed', label: 'Relaxed', tag: 'Race Director in a good mood', bars: 1,
    summary: 'Warnings only for track limits and contact. Jump starts are always penalised. Qualifying lap deleted only after three cuts.',
    trackWarnLimit: 8, trackPenalty: 0, qualiCuts: 3, collisionFirstWarning: true, collisionPenalty: 0, heavyCollisionPenalty: 0,
    contactThreshold: 8, falseStartPenalty: 5, blueFlagGrace: 99, blueFlagPenalty: 0, unsafeReleasePenalty: 0,
  },
  standard: {
    id: 'standard', label: 'Standard FIA', tag: 'Real-world race control', bars: 2,
    summary: 'Real-race practice: two wheels over the white line are legal, only all four wheels clearly over the line at a corner in a fast cut count. Qualifying lap deleted after two cuts; 5 warnings then +5s in the race. Stewards review contact and jump starts.',
    trackWarnLimit: 5, trackPenalty: 5, qualiCuts: 2, collisionFirstWarning: true, collisionPenalty: 5, heavyCollisionPenalty: 5,
    contactThreshold: 7, falseStartPenalty: 5, blueFlagGrace: 6, blueFlagPenalty: 5, unsafeReleasePenalty: 5,
  },
  strict: {
    id: 'strict', label: 'Strict', tag: 'No excuses', bars: 3,
    summary: 'One track-limits warning, then +5s. Contact is reviewed and penalised, heavy contact +10s, jump start +10s.',
    trackWarnLimit: 1, trackPenalty: 5, qualiCuts: 1, collisionFirstWarning: false, collisionPenalty: 5, heavyCollisionPenalty: 10,
    contactThreshold: 5, falseStartPenalty: 10, blueFlagGrace: 4, blueFlagPenalty: 5, unsafeReleasePenalty: 5,
  },
  zero: {
    id: 'zero', label: 'Zero Tolerance', tag: 'Max Verstappen steward mode', bars: 4,
    summary: 'First clear cut costs +5s. Any contact costs +10s. Jump start +10s. Blue flags and pit releases are policed to the letter.',
    trackWarnLimit: 0, trackPenalty: 5, qualiCuts: 1, collisionFirstWarning: false, collisionPenalty: 10, heavyCollisionPenalty: 10,
    contactThreshold: 3.5, falseStartPenalty: 10, blueFlagGrace: 3, blueFlagPenalty: 5, unsafeReleasePenalty: 10,
  },
};

export function getRules(id: Strictness): RuleSet {
  return RULES[id] ?? RULES.standard;
}

export function ruleSummaryBullets(r: RuleSet): string[] {
  return r.summary.split('. ').map((s) => s.trim()).filter(Boolean);
}
