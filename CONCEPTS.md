# Concepts

Shared domain vocabulary for this project - entities, named processes, and status concepts with project-specific meaning. Seeded with core domain vocabulary, then accretes as ce-compound and ce-compound-refresh process learnings; direct edits are fine. Glossary only, not a spec or catch-all.

## Hermes Surfaces

### Runtime
The agent execution layer that owns conversation state, model calls, tools, memory, skills, and gateway behavior across all Hermes frontends.

### Desktop App
The Electron frontend for Hermes that presents sessions, transcript state, configuration, tools, and local UI affordances while talking to the Runtime through supported contracts.

### Theme Surface
A named visual material in the Desktop App, such as chrome, a composer shell, a message bubble, a code card, or a popover, whose color should be owned by the theme contract rather than by one-off component styling.

### Gateway
The runtime bridge that streams session events and exposes request/response methods used by frontends and integrations.

### Hermes Home
The shared local state root that lets multiple Hermes frontends use the same sessions, configuration, credentials, memory, skills, and schedules.

## Relationships

The Desktop App should customize presentation and consume official Runtime and Gateway contracts. Runtime behavior that is not part of those contracts should either be contributed upstream or kept out of the daily Desktop branch, so Hermes Home can stay shared while updates remain safe.
