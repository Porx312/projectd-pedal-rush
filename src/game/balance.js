export const version = 'control-v3-flow'
export const rules = {
  lives: 3,
  ready: 2,
  feedback: 0.75,
  hitFeedback: 0.18,
  specialFeedback: 0.42,
  hitBlock: [4, 6],
  release: 1,
  neutral: 0.025,
  deadzone: 0.012,
  correction: 0.3,
  reactionGrace: 0.2,
  maxError: 3,
  tick: 1 / 120,
  lock: 0.12,
  transition: 0.16,
  overlap: 0.04,
  stabilityWindow: 0.1,
  minDuration: 1.5,
  maxDuration: 4,
  peakSpeed: 0.82,
  targetGap: 15,
  earlyStep: 10,
  earlyMax: 80,
  earlyMin: 20,
  midMin: 10,
  advancedMin: 5,
  technicalLevel: 5,
  advancedLevel: 20,
  linearWeight: 4,
  step: 5,
  brakeMin: 50,
  throttleMin: 40,
  imbalance: 2,
  weightsByType: {
    simple: 0.5,
    earlyTechnical: 1.5,
    technical: 1.2,
    repeat: 0.22,
    short: 2,
    balance: 1.6,
    maxPressure: 0.45,
  },
  firstSwitch: 10,
  switchGap: [8, 12],
  comboStep: 5,
  maxMultiplier: 5,
  grades: [
    ['PERFECT', 98, 100],
    ['GREAT', 95, 75],
    ['GOOD', 90, 50],
    ['OK', 80, 25],
    ['MISS', 0, 0],
  ],
  // Penalty points per unit of tolerance-normalized error or late reaction.
  weights: {
    HIT: { initial: 18, reaction: 10, overshoot: 14 },
    HOLD: { tracking: 12, stability: 18, initial: 4, overshoot: 3 },
    TRAIL: { tracking: 19, stability: 7, initial: 3, overshoot: 3 },
    BUILD: { tracking: 19, stability: 7, overshoot: 3 },
    SWITCH: {
      tracking: 15,
      transition: 10,
      overlap: 14,
      stability: 5,
      initial: 3,
      reaction: 3,
      overshoot: 3,
    },
  },
}
// Level, tolerance, acquisition deadline. Flat introductory bands.
const milestones = [
  [1, 0.15, 2.5],
  [4, 0.15, 2.5],
  [5, 0.12, 2],
  [9, 0.12, 2],
  [10, 0.09, 1.7],
  [20, 0.07, 1.4],
  [30, 0.05, 1.2],
  [50, 0.03, 1],
]
export function difficulty(level) {
  const hi = milestones.findIndex(([n]) => level <= n)
  if (hi < 0) {
    const [, margin, time] = milestones.at(-1)
    return { margin, time }
  }
  const [n, m, t] = milestones[hi]
  if (level === n) return { margin: m, time: t }
  const [prev, a, b] = milestones[hi - 1],
    f = (level - prev) / (n - prev)
  return { margin: a + (m - a) * f, time: b + (t - b) * f }
}
