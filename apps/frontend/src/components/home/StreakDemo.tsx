import { useState } from 'react'
import HabitRow, { weekLabels } from '@/components/ui/HabitRow'
import TakoPet from '@/components/ui/TakoPet'
import { play } from '@/lib/sound'

// Sample habits for the demonstration. Nothing here is saved.
const sample = [
  { name: 'Read ten pages', run: 4 },
  { name: 'Drink water', run: 6 },
  { name: 'Practise guitar', run: 2 },
]
const labels = weekLabels()

/** A playable week: check today off and Tako keeps count. */
export default function StreakDemo() {
  const [checked, setChecked] = useState<Array<boolean>>(
    sample.map(() => false),
  )
  const [cheer, setCheer] = useState(0)
  const count = checked.filter(Boolean).length
  const complete = count === sample.length

  const toggle = (index: number) => {
    const next = checked.map((value, i) => (i === index ? !value : value))
    setChecked(next)
    if (!next[index]) return play('toggle', { throttleMs: 0 })
    setCheer((value) => value + 1)
    play(next.every(Boolean) ? 'success' : 'hello', { throttleMs: 0 })
  }

  return (
    <div className="demo-window">
      <div className="demo-bar" aria-hidden="true">
        <i />
        <i />
        <i />
        <span>tako — today</span>
      </div>
      <div className="demo-body">
        <div className="demo-pet">
          <TakoPet
            mood={complete ? 'happy' : 'idle'}
            cheer={cheer}
            label="Poke Tako"
          />
          <p className="demo-count" role="status">
            <strong>{count}</strong>
            {count === 1 ? ' streak' : ' streaks'} towards your dreams
          </p>
        </div>
        <ul className="habits">
          {sample.map((habit, index) => (
            <HabitRow
              key={habit.name}
              name={habit.name}
              streak={habit.run + (checked[index] ? 1 : 0)}
              // The run ends yesterday; the last bar is today.
              week={labels.map((_, day) =>
                day === 6 ? checked[index] : day >= 6 - habit.run,
              )}
              done={checked[index]}
              labels={labels}
              onToggle={() => toggle(index)}
            />
          ))}
        </ul>
      </div>
    </div>
  )
}
