# MicroSprint

<img src="logo.png" alt="MicroSprint logo" width="160">

An anti-procrastination study tracker for computer science students, with a web app, a terminal app and a local AI model (Gemma, through Ollama). No cloud account or API key is needed.

## Features

- Focus timer with short starts, and a weekly study-day goal
- Tasks, flashcards, code-trace drills and bug post-mortems
- Recall notes that come back for spaced review, an activity map and XP
- With Ollama: quizzes and a tiny first step for a stuck task

## Setup

Needs Python 3.9 or newer. For AI features, install [Ollama](https://ollama.com).

```
python3 -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
ollama pull gemma4:e4b
```

## Run

- Web app: `python3 server.py`, open http://localhost:8000, then turn on **Use Local Ollama** in Settings.
- Terminal app: `python3 microsprint.py`
- Model check: `python3 check_gemma.py`
- Tests: `python3 -m unittest discover tests`

## Privacy and limitations

- The web app saves data in your browser. The terminal app saves to `study_data.json`. The two do not sync.
- The page loads Tailwind and fonts from the internet.

## Tech

HTML, JavaScript, Tailwind (CDN prototype) and Python. `app.js` holds the web logic, `base.css` and `theme.css` the styles.

The web app also works on GitHub Pages without the AI features.

## Roadmap

- Replace the Tailwind CDN with a build step
- Tidy `app.js` into modules
- Share data between the web and terminal apps
- Add a short demo GIF
