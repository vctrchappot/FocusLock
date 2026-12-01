# ADR 0002 – TypeScript 6.0 statt 7.0

**Status:** akzeptiert (neu bewerten bei typescript-eslint-Update)

`typescript-eslint@8.74` deklariert `typescript >=4.8.4 <6.1.0`. TypeScript 7.0 ist zum Zeitpunkt der Entscheidung veröffentlicht, aber mit dem Lint-Setup inkompatibel. Wir pinnen `typescript@6.0.3` (Katalog in `pnpm-workspace.yaml`). Strikter Modus inklusive `noUncheckedIndexedAccess`.

**Konsequenz:** Kein Zugriff auf die nativen TS-7-Performancegewinne, bis typescript-eslint nachzieht.
