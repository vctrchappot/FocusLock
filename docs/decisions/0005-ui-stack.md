# ADR 0005 – UI-Stack in Phase 1

**Status:** akzeptiert

* **Tailwind CSS v4** mit CSS-Tokens (`packages/ui/src/tokens.css`, shadcn-kompatible Namen, OKLCH, Light/Dark über `prefers-color-scheme`). **Inter** als Variable Font, lokal gebündelt (`@fontsource-variable/inter`, keine Netzwerkzugriffe).
* **shadcn/ui/Radix noch nicht eingesetzt:** Phase 1 braucht nur Buttons, ein Sheet und einen Splitter. Eigene, kleine Komponenten vermeiden Radix-Abhängigkeiten im sicherheitskritischen Client. shadcn wird mit der Management Platform (Phase 2) im Paket `packages/ui` eingeführt; die Token-Namen sind bereits kompatibel.
* **Lucide** für Icons. **Tiptap** (StarterKit ohne Link/Code/CodeBlock/HorizontalRule).
* **electron-vite 6 / Vite 8:** Main und Preload als eigenständige CJS-Bundles (`isolatedEntries`), weil sandboxed Preloads keine Geschwisterdateien laden können.
* Texte: Deutsch, an einer Stelle (`renderer/messages.ts`); Engines liefern nur Codes.
