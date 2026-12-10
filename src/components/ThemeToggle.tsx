import { AnimatePresence, motion } from 'motion/react'
import { toggleTheme, useTheme } from '../lib/theme'
import styles from './ThemeToggle.module.css'

/** Switches between the dark and light themes; it shows the theme a click switches to. */
export function ThemeToggle() {
  const theme = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} theme`

  return (
    <button
      type="button"
      className={styles.toggle}
      onClick={toggleTheme}
      aria-label={label}
      title={label}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.svg
          key={next}
          className={styles.icon}
          viewBox="0 0 24 24"
          aria-hidden="true"
          initial={{ opacity: 0, rotate: -60, scale: 0.6 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 60, scale: 0.6 }}
          transition={{ duration: 0.2 }}
        >
          {next === 'light' ? (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </>
          ) : (
            <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
          )}
        </motion.svg>
      </AnimatePresence>
    </button>
  )
}
