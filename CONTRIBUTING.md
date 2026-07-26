# Contributing to FeeMatch Ops

Thank you for your interest in contributing to FeeMatch Ops! This document outlines the process for contributing to the project.

## Development Setup

1. Fork and clone the repository
2. Follow the [Local Setup guide](docs/LOCAL_SETUP.md)
3. Create a branch: `git checkout -b feature/your-feature-name`

## Code Style

- **TypeScript** throughout with strict typing
- **ESLint** for linting — run `bun run lint` before committing
- **Prettier** formatting is enforced via ESLint
- Use `'use client'` and `'use server'` directives appropriately
- All money values use Prisma `Decimal` — never JavaScript `Float`
- Every financial mutation runs inside `prisma.$transaction` with audit events

## Testing

- Write tests for new features in `src/__tests__/`
- Run `bun run test` before submitting a PR
- All tests must pass with zero skipped required tests
- Production build must pass: `bun run build`

## Pull Request Process

1. Ensure all tests pass
2. Ensure lint passes with zero warnings
3. Ensure TypeScript compiles with zero errors
4. Update documentation if needed
5. Write a clear PR description explaining what changed and why

## Financial Code Guidelines

Financial code requires extra care:

- **Never** use JavaScript `Float` for money calculations
- **Always** use `prisma.$transaction` for financial mutations
- **Always** create an audit event in the same transaction
- **Always** verify organisation ownership before any mutation
- **Never** delete financial history — use compensating reversal records
- **Always** use `SELECT ... FOR UPDATE` for concurrent safety

## Commit Messages

Use conventional commits:

```
feature: add new matching rule
fix: correct amount normalization for Indian numbering
docs: update local setup guide
test: add concurrency test for reversal race
```

## Code of Conduct

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
