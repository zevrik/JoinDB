import { motion } from 'motion/react'
import type { LockMode, SessionId } from '../../engine/tx/types'
import styles from './Padlock.module.css'

const MODE_NAMES: Record<LockMode, string> = {
  S: 'a shared (read) lock',
  X: 'an exclusive (write) lock',
  IX: 'an intent-to-write lock',
}

type PadlockProps = { session: SessionId; mode: LockMode; on: string }

/** A held lock: the padlock wears its session's colour, and the letters say who and what. */
export function Padlock({ session, mode, on }: PadlockProps) {
  const label = `${session} holds ${MODE_NAMES[mode]} on ${on}`
  return (
    <motion.span
      className={styles.padlock}
      data-session={session}
      role="img"
      aria-label={label}
      title={label}
      layout
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.4 }}
      transition={{ duration: 0.2 }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className={styles.icon}>
        <path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <rect x="3" y="7" width="10" height="7.5" rx="1.6" fill="currentColor" />
      </svg>
      <span className={styles.text}>
        {session}
        <span className={styles.mode}>{mode}</span>
      </span>
    </motion.span>
  )
}
