# Waymate

- `frontend/`: React + TypeScript + Vite app. Read `frontend/CLAUDE.md` before changing it.
- `backend/`: Express + TypeScript API, Postgres, and Mate, the trip-planning agent. Read `backend/README.md` first.

## Workflow

- Plan each function with Mirza and wait for a yes before writing code. If a decision looks poor, question it and explain why first.
- Every task gets its own branch and its own git worktree off `develop` (sibling folder, for example `../waymate-<task>`). Merge into `develop` when done, then remove the worktree.
- Never push, and never touch `main`, until Mirza says "go live". Don't push other branches unless asked.
- Never commit `.env` files or API keys.
