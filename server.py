"""Run: python3 server.py  then open http://localhost:8000"""

import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import microsprint

PAGE = Path(__file__).with_name("index.html")
FILES = {
    "index.html": "text/html",
    "app.js": "text/javascript",
    "base.css": "text/css",
    "theme.css": "text/css",
    "logo.png": "image/png",
}
HOSTS = {"localhost:8000", "127.0.0.1:8000"}
PROMPTS = {
    "quiz": "Write 3 multiple-choice questions for a CS student on '{title}'. Return ONLY a JSON array of objects "
    "with 'question', 'options' (4 strings), 'answer' (index 0-3) and 'why'.",
    "coach": "A student is putting off this task: '{title}'. Return ONLY a JSON array with one object with "
    "'step' (one tiny action that takes under 5 minutes).",
}


def clean(kind, items):
    """Reject or tidy model output before the page sees it."""
    if kind == "quiz":
        out = [
            {
                "question": str(q["question"]),
                "options": [str(o) for o in q["options"]],
                "answer": int(q["answer"]),
                "why": str(q.get("why", "")),
            }
            for q in items
        ]
        if any(len(q["options"]) != 4 or q["answer"] not in range(4) for q in out):
            raise ValueError("bad quiz")
    else:
        out = [{"step": str(items[0]["step"])}]
    if not out:
        raise ValueError("empty reply")
    return out


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, kind="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.end_headers()
        self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())

    def do_GET(self):
        name = "index.html" if self.path == "/" else self.path.lstrip("/")
        if name in FILES:
            self.reply(200, PAGE.with_name(name).read_bytes(), FILES[name])
        else:
            self.reply(404, {"error": "Not found"})

    def do_POST(self):
        # Only accept requests from the page served here, not from other websites.
        if (
            self.headers.get("Host") not in HOSTS
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.reply(403, {"error": "Forbidden"})
        try:
            kind = self.path.removeprefix("/api/")
            req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            prompt = PROMPTS[kind].format(title=str(req["title"])[:200])
            microsprint.MODEL = str(req.get("model") or microsprint.MODEL)
            self.reply(
                200,
                clean(kind, microsprint.extract_json_array(microsprint.ask_gemma(prompt))),
            )
        except Exception as e:
            self.reply(502, {"error": f"{type(e).__name__}: {e}"})


if __name__ == "__main__":
    print("Starting MicroSprint at http://localhost:8000 (Ctrl+C to stop)")
    try:
        HTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    except OSError:
        print("Could not start: port 8000 is in use. Is MicroSprint already running?")
