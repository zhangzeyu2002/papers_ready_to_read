# papers_ready_to_read

[中文说明 / Chinese README](./README.zh-CN.md)

`papers_ready_to_read` is a lightweight local web app for keeping a paper reading list, enriching entries with metadata, and archiving what you have finished reading with notes, tags, and summaries.

It is designed for a simple workflow:

1. Save a paper link as soon as you see something interesting.
2. Let the app organize the basic metadata for you.
3. Add your own tags, reading notes, and summary.
4. Archive the paper after you finish reading it.

## Features

- Add papers from links
- Fetch real metadata from:
  - `arXiv API`
  - `Crossref API`
  - `Semantic Scholar API`
- Fallback to offline link-based inference when you open the app without the local server
- Organize papers with multiple tags
- Create custom tags with custom colors
- Filter papers by tag
- Archive finished papers
- Store notes and summaries for each paper
- Persist data in browser `localStorage`
- Launch the local metadata-enabled version with one double click on Windows

## Project Structure

```text
papers_ready_to_read/
├─ app.js
├─ index.html
├─ style.css
├─ server.js
├─ start_server.bat
├─ package.json
├─ LICENSE
└─ README.md
```

## How It Works

The project supports two usage modes.

### Mode 1: Open Directly

You can directly open [index.html](./index.html) in your browser.

This mode supports:

- reading list management
- tag creation and filtering
- note taking
- archiving
- local persistence

In this mode, metadata fetching is downgraded to local inference from the URL itself. That means:

- arXiv links may still produce a useful title pattern and year hint
- DOI links may still produce a DOI-based placeholder
- PDF links may still produce a filename-derived title
- real abstract / author fetching will not run

This mode is ideal if you want zero setup and just need a personal paper inbox.

### Mode 2: Run the Local Server

If you want real metadata fetching, run the local server and visit `http://localhost:8732`.

This mode enables:

- real title fetching
- author fetching
- abstract fetching
- better year resolution
- combined metadata fallback across multiple sources

## Quick Start

### Option A: Double Click on Windows

Double click [start_server.bat](./start_server.bat).

It will:

- start `server.js`
- wait briefly
- open `http://localhost:8732` in your browser

This is the fastest way to use the full metadata-enabled version on Windows.

### Option B: Start from the Command Line

Make sure you have Node.js installed.

Then run:

```bash
npm start
```

Or:

```bash
node server.js
```

Then open:

```text
http://localhost:8732
```

## Installation

### Requirements

- Node.js 18+ recommended
- A modern browser such as Chrome, Edge, or Firefox

### Clone the Repository

```bash
git clone git@github.com:zhangzeyu2002/papers_ready_to_read.git
cd papers_ready_to_read
```

### Start the App

```bash
npm start
```

Then open:

```text
http://localhost:8732
```

## Usage Guide

### 1. Add a Paper

Paste a paper URL into the input box.

Supported examples:

- `https://arxiv.org/abs/...`
- `https://doi.org/...`
- direct PDF links
- paper landing pages that include a DOI in the URL

Then choose one of these:

- `Fetch metadata`: only fetches and fills the form
- `Add to list`: fetches metadata and immediately creates the paper entry

### 2. Manage Tags

You can:

- create a new tag
- assign a custom color
- select multiple tags from the dropdown selector
- delete tags you no longer want

When a tag is deleted:

- it is removed from the tag library
- it is removed from all papers
- active filters using that tag are also cleared

### 3. Filter by Tag

Use the filter bar to narrow the visible papers.

The app supports multi-tag filtering. When multiple filters are selected, a paper must contain all selected tags to remain visible.

### 4. Edit Paper Details

Each paper card can be expanded to edit:

- title
- authors
- year
- tags
- abstract
- reading notes
- summary

### 5. Archive a Paper

After finishing a paper, click `Archive`.

Archived papers keep:

- tags
- abstract
- notes
- summary
- fetched metadata source
- metadata refresh status

### 6. Refresh Metadata

If the source page changes or the initial result is incomplete, open a paper card and click `Refresh metadata`.

## Metadata Strategy

### arXiv Links

For `arXiv` links, the app:

1. extracts the arXiv id
2. fetches metadata from the `arXiv API`
3. optionally fills remaining fields from `Semantic Scholar`

### DOI Links

For DOI-based links, the app:

1. extracts the DOI
2. fetches metadata from `Crossref`
3. tries `Semantic Scholar` as a secondary source

### PDF or Other Links

For generic PDF or unsupported links, the app:

- tries to detect a DOI from the URL
- otherwise falls back to URL-based inference

## Data Storage

All user data is currently stored in browser `localStorage`.

That means:

- your data persists across page refreshes
- your data stays available the next time you open the app in the same browser
- your data does not automatically sync across browsers or machines
- clearing browser site data will remove the saved list

## Limitations

- `Semantic Scholar` may apply rate limits
- `Crossref` records do not always include abstracts
- some paper pages only expose a PDF and no DOI or arXiv id
- data is local-only and not synchronized to a cloud backend

## Roadmap Ideas

- export / import JSON
- local file persistence
- better metadata conflict resolution
- editable tag rename and recolor
- search across title / note / summary
- browser extension or bookmarklet for faster paper capture

## Development Notes

This project intentionally stays lightweight:

- no frontend framework
- no database
- no external build system
- no runtime dependencies beyond Node.js

That makes it easy to fork, customize, and run locally.

## License

This project is released under the [MIT License](./LICENSE).
