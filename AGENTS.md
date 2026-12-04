# AGENTS.md — fieldpartner-back

Punto de entrada para agentes de IA (Codex, Copilot, Cursor, Claude Code u otros). Las reglas
completas están en estos archivos; **leelos antes de tocar código**:

1. [`CLAUDE.md`](CLAUDE.md): estructura obligatoria de módulos, checklist de seguridad por
   endpoint, Prisma, PostGIS y la deuda conocida. Vale para cualquier agente, no solo Claude.
2. [`.claude/claude-security-guidance.md.md`](.claude/claude-security-guidance.md.md): guía de
   seguridad, obligatoria.
3. [`CONTRIBUTING.md`](CONTRIBUTING.md): entorno local, flujo de ramas y PR, migraciones, CI y
   Jira.

## Reglas que no se negocian

- NestJS + Prisma + PostgreSQL/PostGIS. Código, modelos, carpetas y DTOs en **inglés**; los
  mensajes para el usuario final pueden ir en español.
- Cada módulo: controller → service → repository (+ `businessLogic/` y `dto/`), como
  `src/account/`. Prisma solo se inyecta en repositories y en `businessLogic/`.
- Cada endpoint: `@UseGuards(RolesGuard)` + `@Roles(...)`, la cuenta sale de `req.caller`
  (`resolveTargetAccount` / `accountFilter`), nunca del body; DTOs de entrada con
  class-validator y de respuesta con `<DOMINIO>_SELECT`; las referencias a otras entidades se
  validan contra la misma cuenta; y lleva su `*.spec.ts`.
- Geometrías (`Unsupported("geometry(...)")`) solo con SQL parametrizado en el repository
  (`$queryRaw`, nunca `$queryRawUnsafe` con strings armados).
- Migraciones: `npm run db:new-migration -- <descripcion>`, **nunca** `prisma migrate dev`,
  y nunca editar una migración que ya está en `main`. Ver CONTRIBUTING.md § 3.
- Todo trabajo va asociado a una tarjeta Jira KAN, en su propia rama, con PR a `main`. Jira
  se usa con la cuenta de la persona que te maneja (MCP de Atlassian con OAuth o su API token
  personal), nunca con credenciales compartidas. Estados, labels y qué comentar al terminar:
  CONTRIBUTING.md § 5.
- Secretos solo desde env; no loguear tokens ni respuestas de Cognito; los tests mockean Cognito
  y nunca tocan AWS.

## Antes de dar algo por terminado

```bash
npm run build
npm test
npm run lint                 # 0 warnings
npm run db:check-drift       # si cambió schema.prisma o hay migraciones nuevas
npm run db:check-migrations -- origin/main
```

Si un comando falla, se arregla la causa; no se desactivan reglas de lint, tests ni checks de CI
para que pase.
