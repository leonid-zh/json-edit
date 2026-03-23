# JSON Edit

Small self-hosted editor for project JSON files with a simple web UI.

It lets you manage named variables visually, keep optional comments in separate sidecar files, and publish clean JSON files at `/projects/<project>.json` without exposing editor-only notes.

## Features

- Visual editor for `string`, `number`, `boolean`, `list`, and `json` values
- Two editing modes for lists: text editor or item blocks
- Per-variable comments stored separately from public JSON
- Password-protected UI
- Autosave
- Project rename, delete, reorder, and drag-and-drop sorting
- Public static JSON endpoint for each project

## Project Structure

```text
api/
  main.py              FastAPI backend
  static/              Frontend files
data/
  auth/                Password hash file
  projects/            Public JSON files
  project-comments/    Editor-only comments
nginx/
  nginx.conf           Static JSON + reverse proxy
deploy/
  compose.yml          Public-safe deployment example
compose.yml            Current local deployment config
```

## Quick Start

### Docker Compose

Use the example compose file as a starting point:

```bash
docker compose -f deploy/compose.yml up --build
```

Then open:

- UI: `https://example.com`
- Public JSON: `https://example.com/projects/<project>.json`

On first launch the app will ask you to create a password.

## Data Model

- Public project data is stored in `data/projects/<project>.json`
- Comments are stored in `data/project-comments/<project>.json`
- Password auth is stored in `data/auth/password.json`

Comments are not included in the public JSON output.

## Environment Variables

- `DATA_DIR` default: `/data/projects`
- `COMMENTS_DIR` default: sibling `project-comments` directory next to `DATA_DIR`
- `AUTH_PASSWORD_FILE` default: `/data/auth/password.json`
- `AUTH_TOKEN` optional: fixed password from environment instead of stored hash

## Publishing Checklist

- Keep real project files out of git
- Keep password files out of git
- Use `deploy/compose.yml` as the public deployment example
- Add a license before publishing
- Replace the working title if you choose a final product name
