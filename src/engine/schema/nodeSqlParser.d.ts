// The PostgreSQL-only build (~300 KB instead of 2.4 MB for all dialects) is CommonJS and only
// works as a default import under Node ESM, but its bundled typings declare no default export.
declare module 'node-sql-parser/build/postgresql.js' {
  import type { Parser } from 'node-sql-parser'

  const nodeSqlParser: { Parser: typeof Parser }
  export default nodeSqlParser
}
