import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'

/**
 * Fades and lifts a page in, and out when the route changes. With reduced motion on, the page
 * only cross-fades: no movement.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion()
  const offset = reduceMotion ? 0 : 8

  return (
    <motion.div
      initial={{ opacity: 0, y: offset }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -offset }}
      transition={{ duration: reduceMotion ? 0.12 : 0.25, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  )
}
