import { formatFd } from '../../engine/normalize/fds'
import { NORMAL_FORMS, type Analysis } from '../../engine/normalize/types'
import styles from './AnalysisCard.module.css'

const keyText = (key: readonly string[]) => (key.length === 1 ? key[0] : `(${key.join(', ')})`)

/** The table's normal form as a ladder, its keys, and each dependency that holds it back. */
export function AnalysisCard({ analysis }: { analysis: Analysis }) {
  const reached = NORMAL_FORMS.indexOf(analysis.form)
  return (
    <section className={styles.card} aria-label="Normal form">
      <header className={styles.header}>
        <h2 className={styles.title}>
          <code>{analysis.relation.name}</code> is in {analysis.form}
        </h2>
        <ol className={styles.ladder} aria-label={`Reaches ${analysis.form}`}>
          {NORMAL_FORMS.map((form, index) => (
            <li key={form} className={styles.rung} data-reached={index <= reached}>
              {form}
            </li>
          ))}
        </ol>
      </header>
      <p className={styles.keys}>
        {analysis.keys.length === 1 ? 'Key' : 'Candidate keys'}:{' '}
        {analysis.keys.map((key, index) => (
          <code key={index} className={styles.key}>
            {keyText(key)}
          </code>
        ))}
      </p>
      {analysis.violations.length === 0 ? (
        <p className={styles.good}>
          Every column depends on the key, the whole key, and nothing but the key.
        </p>
      ) : (
        <ul className={styles.violations}>
          {analysis.violations.map((violation) => (
            <li
              key={`${violation.form}${formatFd(violation.fd)}`}
              className={styles.violation}
              data-form={violation.form}
            >
              <span className={styles.badge}>Breaks {violation.form}</span>
              <span>{violation.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
