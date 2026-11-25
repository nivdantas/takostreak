import type { Habit, Personality, Stage } from '../../api/api'

/** Each Tako's colours, from Tako's own peach out to a few friends. */
export const COLORS: Record<string, { label: string; skin: string }> = {
  peach: { label: 'Peach', skin: '#f6a286' },
  coral: { label: 'Coral', skin: '#f98062' },
  rose: { label: 'Rose', skin: '#f2a7bb' },
  lilac: { label: 'Lilac', skin: '#c7b5e6' },
  sky: { label: 'Sky', skin: '#9fcbee' },
  mint: { label: 'Mint', skin: '#9fd9b6' },
  butter: { label: 'Butter', skin: '#f6d67a' },
  cocoa: { label: 'Cocoa', skin: '#c49a80' },
}

/** A Tako's skin colour; unknown colours fall back to Tako's own peach. */
export const skinOf = (color?: string) =>
  color && Object.hasOwn(COLORS, color) ? COLORS[color].skin : COLORS.peach.skin

/** Mirrors the backend: the level each look unlocks at. */
export const PATTERNS = [
  { id: 'plain', label: 'Plain', level: 1 },
  { id: 'freckles', label: 'Freckles', level: 1 },
  { id: 'spots', label: 'Spots', level: 3 },
  { id: 'stripes', label: 'Stripes', level: 5 },
]

export const ACCESSORIES = [
  { id: 'none', label: 'None', level: 1 },
  { id: 'bow', label: 'Bow', level: 2 },
  { id: 'leaf', label: 'Leaf', level: 3 },
  { id: 'cap', label: 'Cap', level: 4 },
  { id: 'glasses', label: 'Glasses', level: 5 },
  { id: 'scarf', label: 'Scarf', level: 6 },
  { id: 'flower', label: 'Flower', level: 7 },
  { id: 'crown', label: 'Crown', level: 9 },
]

export const PERSONALITIES: Array<{
  id: Personality
  label: string
  blurb: string
}> = [
  { id: 'cheerful', label: 'Cheerful', blurb: 'Celebrates everything.' },
  { id: 'calm', label: 'Calm', blurb: 'Gentle, no pressure.' },
  { id: 'cheeky', label: 'Cheeky', blurb: 'Teases you into it.' },
  { id: 'sleepy', label: 'Sleepy', blurb: 'Yawns, but shows up.' },
]

export const STAGES: Record<Stage, { label: string; scale: number }> = {
  hatchling: { label: 'Hatchling', scale: 0.74 },
  sprout: { label: 'Sprout', scale: 0.84 },
  tako: { label: 'Tako', scale: 0.92 },
  grand: { label: 'Grand Tako', scale: 1 },
  legend: { label: 'Legend', scale: 1 },
}

export const LEVELS = [0, 3, 7, 14, 30, 60, 100, 180, 365]

export const EMOJIS = [
  '🐙',
  '📚',
  '💧',
  '🏃',
  '🧘',
  '🎸',
  '✍️',
  '🥦',
  '💤',
  '🦷',
  '🧹',
  '💊',
  '🚶',
  '🍎',
  '🎨',
  '💻',
  '🌱',
  '☀️',
  '🧠',
  '🏋️',
  '🚴',
  '🙏',
  '📵',
  '💰',
]

export type Mood = 'idle' | 'happy' | 'shy' | 'sleepy' | 'sad'

/** How a habit's Tako feels about today. */
export function moodFor(habit: Habit): Mood {
  if (habit.today.done) return 'happy'
  if (!habit.today.scheduled) return 'sleepy'
  const yesterday = habit.days.at(-2)
  if (yesterday?.status === 'missed' && habit.streak === 0) return 'sad'
  return 'idle'
}

const lines: Record<Personality, Record<Mood, Array<string>>> = {
  cheerful: {
    idle: [
      'Ready when you are!',
      "Today's a good day for it!",
      'Let’s do this together!',
    ],
    happy: ['We did it! 🎉', 'Look at us go!', 'Best. Day. Ever.'],
    sleepy: ['Rest day! Enjoy it.', 'No plans today. Snacks?'],
    sad: ["It's okay! Fresh start today.", 'Missed one. We bounce back!'],
    shy: ['Not peeking!'],
  },
  calm: {
    idle: ['Whenever you’re ready.', 'One small step is enough.'],
    happy: ['Nicely done.', 'That felt good, didn’t it?'],
    sleepy: ['A quiet day. That’s fine too.'],
    sad: ['Yesterday is gone. Today is here.'],
    shy: ['Eyes closed.'],
  },
  cheeky: {
    idle: [
      'I’m watching you. 👀',
      'Tick tock…',
      'Bet you won’t. (Prove me wrong.)',
    ],
    happy: ['Fine, I’m impressed.', 'Show-off. 😏'],
    sleepy: ['Day off? Lucky you.'],
    sad: ['We don’t talk about yesterday.'],
    shy: ['I would never look. Probably.'],
  },
  sleepy: {
    idle: ['*yawn* …now?', 'Five more minutes, then we go.'],
    happy: ['Done. Nap time. zzz', 'Good. Back to bed.'],
    sleepy: ['zzz… rest day… zzz'],
    sad: ['I slept through yesterday too.'],
    shy: ['…already asleep.'],
  },
}

/** A line for Tako to say, stable for the day so it doesn't flicker. */
export function lineFor(personality: Personality, mood: Mood, seed = 0) {
  const options = lines[personality][mood]
  return options[Math.abs(seed) % options.length]
}

export const unitLabel = (unit: 'day' | 'week', count: number) =>
  `${count} ${unit}${count === 1 ? '' : 's'}`

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function describeSchedule(habit: Pick<Habit, 'schedule'>) {
  const { kind, days, target } = habit.schedule
  if (kind === 'daily') return 'Every day'
  if (kind === 'weekly') return `${target}× a week`
  if (days.length === 5 && !days.includes(0) && !days.includes(6))
    return 'Weekdays'
  return days.map((day) => WEEKDAYS[day]).join(' · ')
}
