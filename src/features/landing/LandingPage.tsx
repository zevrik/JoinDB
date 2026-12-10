import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { SiteLayout } from '../../components/SiteLayout'
import { ROUTES } from '../../lib/routes'
import { NormalizeDemo } from '../normalize'
import styles from './LandingPage.module.css'

/** One card per workspace tab, in the same order as the tabs. */
const FEATURES = [
  {
    title: 'Schema Studio',
    text: 'Draw tables, keys and links on a canvas, or paste CREATE TABLE. Cards and SQL stay in sync.',
  },
  {
    title: 'Data Forge',
    text: 'Fill every table with realistic rows from a seed. The same seed always gives the same rows.',
  },
  {
    title: 'Query Theater',
    text: 'Watch a query scan, join and filter row by row, with its plan drawn as a graph.',
  },
  {
    title: 'Compare',
    text: 'Run queries side by side, then grow the data to ten million rows and see which one breaks.',
  },
  {
    title: 'Optimize',
    text: 'Get faster rewrites of a slow query, each one run on your data to prove it returns the same rows.',
  },
  {
    title: 'Transactions',
    text: 'Two sessions and real locks: watch dirty reads, non-repeatable reads and deadlocks happen.',
  },
  {
    title: 'Normalize',
    text: 'Declare dependencies, check them against the data, and split a table into 2NF, 3NF or BCNF.',
  },
] as const

/** The home page for visitors who are not signed in: what JoinDB does, and a demo to try. */
export function LandingPage() {
  const { hash } = useLocation()

  // Footer links such as /#demo arrive from other pages; the router does not scroll to them.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <SiteLayout
      brandTo={ROUTES.home}
      brandLabel="JoinDB home"
      signedIn={false}
      actions={
        <Link className={styles.signIn} to={ROUTES.signIn}>
          Sign in
        </Link>
      }
    >
      <section className={styles.hero} aria-labelledby="hero-title">
        <p className={styles.eyebrow}>An interactive DBMS simulator</p>
        <h1 id="hero-title" className={styles.title}>
          See how a database <span className={styles.accent}>really</span> works.
        </h1>
        <p className={styles.lead}>
          Build tables visually or paste SQL, generate realistic rows, then watch every query run
          step by step: joins, indexes, locks and normal forms included.
        </p>
        <div className={styles.ctas}>
          <Link className={styles.primary} to={ROUTES.signIn}>
            Get started free
          </Link>
          <a className={styles.secondary} href="#demo">
            Try the live demo
          </a>
        </div>
      </section>

      <section id="demo" className={styles.demo} aria-labelledby="demo-title">
        <div className={styles.demoText}>
          <h2 id="demo-title" className={styles.sectionTitle}>
            Live demo: normalize a table
          </h2>
          <p className={styles.note}>
            This enrollments table repeats every student and course. Press Split and watch it break
            apart, one dependency at a time. Every step comes from the same engine the app uses;
            nothing here is pre-recorded.
          </p>
        </div>
        <NormalizeDemo />
      </section>

      <section id="features" className={styles.features} aria-labelledby="features-title">
        <h2 id="features-title" className={styles.sectionTitle}>
          Seven tools, one project
        </h2>
        <ul className={styles.grid}>
          {FEATURES.map((feature, index) => (
            <li key={feature.title} className={styles.feature}>
              <span className={styles.number} aria-hidden="true">
                {index + 1}
              </span>
              <h3 className={styles.featureTitle}>{feature.title}</h3>
              <p className={styles.note}>{feature.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.closing} aria-labelledby="closing-title">
        <h2 id="closing-title" className={styles.sectionTitle}>
          Your projects, saved to your account
        </h2>
        <p className={styles.note}>
          Sign in with Google or GitHub. Every project is saved to your account and opens again on
          any device, right where you left it.
        </p>
        <Link className={styles.primary} to={ROUTES.signIn}>
          Get started free
        </Link>
      </section>
    </SiteLayout>
  )
}
