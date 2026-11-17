import { Link } from '@tanstack/react-router'
import StreakDemo from './StreakDemo'
import TakoPet from '@/components/ui/TakoPet'
import Reveal from '@/components/ui/Reveal'

const promises = [
  [
    'Any streak',
    'Reading, water, practice, rest. If you can do it today, Tako can count it.',
  ],
  [
    'Any time',
    'One check-in a day keeps a streak alive. It takes a single tap.',
  ],
  [
    'Thought for you',
    'A habit tracker that stays small and friendly, so showing up is the easy part.',
  ],
]

const Main = () => {
  return (
    <main id="top">
      <section className="hero container">
        <div className="hero-copy">
          <p className="eyebrow">Habit streaks / one day at a time</p>
          <h1>
            <span className="hero-line">
              <span>Build</span>
            </span>
            <span className="hero-line">
              <em>takoish</em>
            </span>
            <span className="hero-line">
              <span>
                streaks<i>.</i>
              </span>
            </span>
          </h1>
          <p className="lead">
            Track any streak, any time, and reach your goals with a habit
            tracker that was thought for you.
          </p>
          <div className="actions">
            <Link to="/register" className="button">
              Start a streak <span aria-hidden="true">→</span>
            </Link>
            <Link to="/login" className="text-link">
              I already have an account
            </Link>
          </div>
        </div>
        <div className="hero-pet">
          <span className="pet-halo" aria-hidden="true" />
          <TakoPet label="Poke Tako" />
          <p className="eyebrow">Tako / poke me</p>
        </div>
      </section>

      <section className="section container">
        <Reveal>
          <div className="section-label">
            <span>01 / Try it</span>
            <span aria-hidden="true">↓</span>
          </div>
          <div className="split">
            <h2>
              Streaks <em>thought for you.</em>
            </h2>
            <p className="lead">
              Check today off and watch the week fill in. This is a
              demonstration with sample habits; nothing is saved.
            </p>
          </div>
          <StreakDemo />
        </Reveal>
      </section>

      <section className="section container">
        <Reveal>
          <div className="section-label">
            <span>02 / How it works</span>
            <span aria-hidden="true">↓</span>
          </div>
          <ul className="facts">
            {promises.map(([title, body], index) => (
              <li key={title} data-sound-hover="tick">
                <span className="fact-label">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      <footer className="site-footer">
        <div className="container">
          <Reveal>
            <h2>
              One day <em>at a time.</em>
            </h2>
            <Link to="/register" className="button button-light">
              Start a streak <span aria-hidden="true">→</span>
            </Link>
          </Reveal>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} TakoStreak</span>
            <div>
              <a
                href="https://github.com/nivdantas/takostreak"
                target="_blank"
                rel="noreferrer"
              >
                Source ↗
              </a>
              <a href="#top">Back to top ↑</a>
            </div>
          </div>
        </div>
      </footer>
    </main>
  )
}
export default Main
