# grading-app

Desktop app for quick viewing and grading Jupyter notebooks submitted by students.

## Stack

- React + TypeScript + Vite
- Tauri desktop shell
- SQLite local database
- Vitest for focused unit tests

## Core workflow

1. Select the local `prace/` folder.
2. Scan Teams-like submissions.
3. Review notebooks in the original saved form: markdown, code cells, and stored outputs.
4. Grade each submission from `0` to `10`.
5. Add late-submission metadata and keep raw and final scores separately.
6. Export raw data or reports as CSV/JSON.

The scanner expects a structure like:

```text
prace/
  lab1/
    Jan_Kowalski/
      lab1/
        Wersja 1/
          projekt.ipynb
```

When multiple `Wersja N` folders exist, the highest numeric version is selected.

## Development

Install dependencies:

```bash
npm install
```

Run the frontend only:

```bash
npm run dev
```

This mode is useful only for UI work. Local folder scanning, SQLite, notebook file reads, and exports require Tauri.

Run the desktop app:

```bash
npm run tauri:dev
```

Run tests:

```bash
npm test
```

Build frontend:

```bash
npm run build
```

Build desktop package:

```bash
npm run tauri:build
```

Tauri commands require a local Rust toolchain with `cargo` available.
