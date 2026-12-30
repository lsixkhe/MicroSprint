import json
import os
import re
import subprocess
import time
from datetime import date, datetime, timedelta
import ollama

DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "study_data.json")
MODEL = "gemma4:e4b"

RATING_PRIORITY = {
    "hard": 0,
    None: 1,
    "good": 2,
    "easy": 3,
}


def load_data():
    data = {}
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
        except (json.JSONDecodeError, UnicodeDecodeError):
            os.replace(DATA_FILE, DATA_FILE + ".broken")
            print("Your data file was damaged. It was kept as study_data.json.broken.")
    for key in ("tasks", "flashcard_decks", "bug_logs"):
        data.setdefault(key, [])
    for key in ("sessions_completed", "total_minutes", "current_streak", "best_streak"):
        data.setdefault(key, 0)
    data.setdefault("last_study_date", None)
    return data


def save_data(data):
    # Write a temporary file first so a crash cannot leave half a data file
    with open(DATA_FILE + ".tmp", "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    os.replace(DATA_FILE + ".tmp", DATA_FILE)


def get_active_streak(data):
    last_str = data.get("last_study_date")
    streak = data.get("current_streak", 0)
    if not last_str or streak <= 0:
        return 0
    try:
        last_day = date.fromisoformat(last_str)
    except ValueError:
        return 0
    today = date.today()
    if today == last_day or today == last_day + timedelta(days=1):
        return streak
    return 0


def update_streak_on_completion(data):
    today = date.today()
    today_str = today.isoformat()
    last_str = data.get("last_study_date")
    current = data.get("current_streak", 0)

    if last_str == today_str:
        new_streak = max(current, 1)
    else:
        yesterday_str = (today - timedelta(days=1)).isoformat()
        if last_str == yesterday_str and current > 0:
            new_streak = current + 1
        else:
            new_streak = 1

    data["current_streak"] = new_streak
    data["last_study_date"] = today_str
    data["best_streak"] = max(data.get("best_streak", 0), new_streak)
    return new_streak


def send_macos_notification(title, message, sound="Glass"):
    safe_title = title.replace("\\", "\\\\").replace('"', '\\"')
    safe_message = message.replace("\\", "\\\\").replace('"', '\\"')
    script = (
        f'display notification "{safe_message}" '
        f'with title "{safe_title}" sound name "{sound}"'
    )
    try:
        subprocess.run(
            ["osascript", "-e", script],
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=5,
        )
    except Exception:
        pass


def extract_json_array(text):
    cleaned = re.sub(r"```(?:json)?\s*|\s*```", "", text.strip(), flags=re.IGNORECASE)
    start = cleaned.find("[")
    end = cleaned.rfind("]")
    if start == -1 or end == -1:
        raise ValueError("No JSON array found in model response.")
    return json.loads(cleaned[start : end + 1])


def ask_gemma(prompt):
    response = ollama.chat(
        model=MODEL,
        messages=[{"role": "user", "content": prompt}],
    )
    if isinstance(response, dict):
        return response["message"]["content"]
    return response.message.content


def show_tasks(data):
    print("\n--- Your Study Tasks ---")
    if not data["tasks"]:
        print("No tasks yet! Add one to get started.")
    else:
        for i, task in enumerate(data["tasks"], start=1):
            status = "✅" if task["done"] else "⏳"
            mode = task.get("mode", "cs").upper()
            print(f"{i}. {status} [{mode}] {task['title']} (Added: {task.get('created', 'unknown')})")

    active_streak = get_active_streak(data)
    best_streak = data.get("best_streak", 0)
    print(
        f"\nStats: {data['sessions_completed']} focus sessions | "
        f"{data['total_minutes']} mins studied | "
        f"🔥 Streak: {active_streak}d (Best: {best_streak}d) | "
        f"{len(data['flashcard_decks'])} decks | {len(data['bug_logs'])} bug logs"
    )


def pick_task(data, prompt_text):
    show_tasks(data)
    if not data["tasks"]:
        return None
    choice = input(f"\n{prompt_text}: ").strip()
    if not choice.isdigit() or not (1 <= int(choice) <= len(data["tasks"])):
        print("Invalid task number.")
        return None
    return data["tasks"][int(choice) - 1]


def add_task(data):
    title = input("\nWhat do you need to study/build? ").strip()
    if not title:
        print("Task can't be empty.")
        return
    mode_in = input("Mode: (1) CS/Practical [default]  (2) General/Essay: ").strip()
    mode = "general" if mode_in == "2" else "cs"
    data["tasks"].append(
        {
            "title": title,
            "mode": mode,
            "done": False,
            "created": datetime.now().strftime("%b %d, %I:%M %p"),
        }
    )
    save_data(data)
    print(f"Added [{mode.upper()}]: '{title}'")


def anti_procrastination_coach(data):
    task_obj = pick_task(data, "Enter the task number you're procrastinating on")
    if not task_obj:
        return
    task = task_obj["title"]
    mode = task_obj.get("mode", "cs")
    reason = input(
        "Why are you avoiding it? (e.g., blank page, segfault, tired): "
    ).strip()

    print("\n🤖 Gemma is carving out your smallest starter slice...")
    if mode == "cs":
        prompt = (
            f"CS student procrastinating on: '{task}'. Blocker: '{reason}'. "
            "Give ONE concrete, runnable 5-minute starter slice (e.g., 1 test case, "
            "function stub, or single log check), plus 1 edge case to watch for."
        )
    else:
        prompt = (
            f"Student procrastinating on: '{task}'. Blocker: '{reason}'. "
            "Give ONE 5-minute starter step to break friction, followed by one brief "
            "encouraging sentence. Keep it under 4 sentences."
        )

    try:
        print("\n" + ask_gemma(prompt) + "\n")
    except Exception as e:
        print(f"\nError connecting to Ollama: {e}")


def normalize_card(card):
    card.setdefault("rating", None)
    card.setdefault("reps", 0)
    card.setdefault("last_reviewed", None)
    return card


def flip_through_cards(title, cards, allow_rating=False):
    if not cards:
        print("This deck has no cards.")
        return False

    indexed = [(i, normalize_card(c)) for i, c in enumerate(cards)]
    ordered = (
        sorted(
            indexed,
            key=lambda pair: (RATING_PRIORITY.get(pair[1].get("rating"), 1), pair[0]),
        )
        if allow_rating
        else indexed
    )

    changed = False
    print(f"\n--- Flashcards: {title} (Press Enter to flip) ---")
    for pos, (_, card) in enumerate(ordered, start=1):
        rating_tag = f" [{card['rating'].upper()}]" if card.get("rating") else ""
        print(
            f"\nCard {pos}/{len(ordered)}{rating_tag} — FRONT: {card.get('front', '')}"
        )
        input("  [Press Enter to reveal answer]")
        print(f"  BACK:  {card.get('back', '')}")

        if allow_rating:
            while True:
                rate = input(
                    "  Rate: (1) Hard  (2) Good  (3) Easy  [Enter = skip]: "
                ).strip()
                if rate == "":
                    break
                mapping = {"1": "hard", "2": "good", "3": "easy"}
                if rate in mapping:
                    card["rating"] = mapping[rate]
                    card["reps"] = card.get("reps", 0) + 1
                    card["last_reviewed"] = date.today().isoformat()
                    changed = True
                    break
                print("  Enter 1, 2, 3, or press Enter to skip.")
    return changed


def run_flashcards(data, task_obj):
    task = task_obj["title"]
    mode = task_obj.get("mode", "cs")
    print(f"\nGenerating flashcards for '{task}'...")
    style_hint = (
        "Focus on complexity trade-offs, invariants, failure modes, and gotchas."
        if mode == "cs"
        else "Focus on core mechanisms, comparisons, and concise recall."
    )
    prompt = (
        f"Create 5 study flashcards for: '{task}'. {style_hint} "
        "Return ONLY a JSON array of objects with keys 'front' and 'back'."
    )
    try:
        cards = [normalize_card(c) for c in extract_json_array(ask_gemma(prompt))]
    except Exception as e:
        print(f"Could not parse flashcards cleanly ({e}).")
        return

    flip_through_cards(task, cards, allow_rating=False)
    if input("\nSave this deck to study_data.json? (y/n): ").strip().lower() == "y":
        data["flashcard_decks"].append(
            {
                "task": task,
                "mode": mode,
                "created": datetime.now().strftime("%b %d, %I:%M %p"),
                "cards": cards,
            }
        )
        save_data(data)
        print("Deck saved! ")


def review_saved_decks(data):
    decks = data.get("flashcard_decks", [])
    if not decks:
        print("\nNo saved flashcard decks yet.")
        return

    print("\n--- Saved Flashcard Decks ---")
    for i, deck in enumerate(decks, start=1):
        cards = [normalize_card(c) for c in deck.get("cards", [])]
        hard_count = sum(1 for c in cards if c.get("rating") == "hard")
        hard_note = f", {hard_count} hard" if hard_count else ""
        print(
            f"{i}. [{deck.get('mode', 'cs').upper()}] {deck.get('task', 'Untitled')} ({len(cards)} cards{hard_note})"
        )

    choice = input("\nEnter a deck number to review (or Enter to cancel): ").strip()
    if not choice.isdigit() or not (1 <= int(choice) <= len(decks)):
        return

    idx = int(choice) - 1
    deck = decks[idx]
    if flip_through_cards(
        deck.get("task", "Saved Deck"), deck.get("cards", []), allow_rating=True
    ):
        save_data(data)
        print("Ratings saved — Hard cards will appear first next time. ")

    if input("\nDelete this deck? (y/N): ").strip().lower() == "y":
        decks.pop(idx)
        save_data(data)
        print("Deck deleted.")


def parse_quiz(items):
    questions = []
    for q in items[:3]:
        options = [re.sub(r"^[A-Da-d][).:]\s+", "", str(o)) for o in q["options"]]
        answer = str(q["answer"]).strip().upper()[:1]
        if len(options) != 4 or answer not in ("A", "B", "C", "D"):
            raise ValueError("the model returned an invalid question")
        questions.append({**q, "options": options, "answer": answer})
    if not questions:
        raise ValueError("the model returned no questions")
    return questions


def run_quiz(task_obj):
    task = task_obj["title"]
    mode = task_obj.get("mode", "cs")
    prompt = (
        f"Create a 3-question multiple-choice quiz for: '{task}'. "
        f"{'Prioritize output prediction, edge cases, and Big-O.' if mode == 'cs' else 'Prioritize distinctions.'} "
        "Return ONLY a JSON array of 3 objects with keys: question, options (4 strings), answer (A/B/C/D), explanation."
    )
    try:
        questions = parse_quiz(extract_json_array(ask_gemma(prompt)))
    except Exception as e:
        print(f"Could not parse quiz cleanly ({e}).")
        return

    score = 0
    for i, q in enumerate(questions, start=1):
        print(f"\nQ{i}: {q.get('question', '')}")
        for letter, opt in zip("ABCD", q["options"]):
            print(f"  {letter}) {opt}")
        ans = input("Your answer (A/B/C/D): ").strip().upper()[:1]
        correct = str(q.get("answer", "")).strip().upper()[:1]
        if ans == correct:
            print(" Correct!")
            score += 1
        else:
            print(f"❌ Answer: {correct}")
        if q.get("explanation"):
            print(f"   Why: {q['explanation']}")
    print(f"\n Final Score: {score}/{len(questions)}")


def run_code_trace_drill(task_obj):
    prompt = (
        f"Create ONE short CS trace or debugging drill for '{task_obj['title']}' "
        "(code under 15 lines), then 'SOLUTION:' on its own line with answer + 1-line fix."
    )
    try:
        raw = ask_gemma(prompt)
    except Exception as e:
        print(f"\nError connecting to Ollama: {e}")
        return
    parts = re.split(r"\n?SOLUTION:\s*", raw, maxsplit=1, flags=re.IGNORECASE)
    print("\n" + parts[0].strip())
    input("\n  [Press Enter for SOLUTION]")
    if len(parts) > 1:
        print("\nSOLUTION:\n" + parts[1].strip())


def flashcards_or_quiz(data):
    task_obj = pick_task(data, "Pick a task number for practice")
    if not task_obj:
        return
    print(
        "\n1. Quick Flashcards (5 cards)\n2. 3-Question Quiz\n3. Code Trace Drill (CS)"
    )
    mode = input("Choose 1, 2, or 3: ").strip()
    if mode == "1":
        run_flashcards(data, task_obj)
    elif mode == "2":
        run_quiz(task_obj)
    elif mode == "3":
        run_code_trace_drill(task_obj)


def log_bug_postmortem(data):
    if data["bug_logs"] and input("\nView saved post-mortems first? (y/N): ").strip().lower() == "y":
        for log in data["bug_logs"]:
            print(f"\n[{log['date']}] {log['topic']}: {log['error']}")
            print(f"  Cause: {log.get('root_cause', '')}\n  Fix: {log.get('fix', '')}")
    topic = input("\nModule / lab / topic (Enter to cancel): ").strip()
    if not topic:
        return
    error = input("Symptom or error message: ").strip()
    if not error:
        print("Not saved: an error message is needed.")
        return
    data["bug_logs"].append(
        {
            "date": date.today().isoformat(),
            "topic": topic,
            "error": error,
            "root_cause": input("Root cause: ").strip(),
            "fix": input("Fix / test added: ").strip(),
        }
    )
    save_data(data)
    print("Bug post-mortem saved. ")


def start_focus_timer(data, default_minutes=None, label=None):
    if default_minutes is None:
        mins_input = input("\nMinutes to focus (default 5): ").strip()
        minutes = int(mins_input) if mins_input.isdigit() and int(mins_input) > 0 else 5
    else:
        minutes = default_minutes

    header = f" ({label})" if label else ""
    print(f"\nFocus session started for {minutes}m{header}! Ctrl+C to stop early.\n")
    end = time.monotonic() + minutes * 60
    try:
        while (total_seconds := round(end - time.monotonic())) > 0:
            mins, secs = divmod(total_seconds, 60)
            print(f"\r  Time left: {mins:02d}:{secs:02d}", end="", flush=True)
            time.sleep(1)
        data["sessions_completed"] += 1
        data["total_minutes"] += minutes
        streak = update_streak_on_completion(data)
        save_data(data)
        print(f"\n\n Complete! Streak: {streak}d.")
        send_macos_notification(
            "MicroSprint AI — Focus Complete!", f"{minutes}m logged. Streak: {streak}d."
        )
        return True
    except KeyboardInterrupt:
        print("\n\n⏸ Stopped early.")
        return False


def mark_done(data):
    task_obj = pick_task(data, "Enter task number to mark done")
    if task_obj:
        task_obj["done"] = True
        save_data(data)
        print("Marked complete! ")


def main():
    data = load_data()
    while True:
        print("\n==========================================")
        print("      MicroSprint — CS & Labs (Gemma 4)")
        print("==========================================")
        print("1. View Tasks & Stats")
        print("2. Add Task (CS / General)")
        print("3. Beat Procrastination (Starter Slice)")
        print("4. Start Focus Timer")
        print("5. Mark Task Done")
        print("6. Flashcards, Quiz, or Code Trace Drill")
        print("7. Review Saved Flashcard Decks")
        print("8. Log Bug Post-Mortem (CS)")
        print("9. Quit")

        choice = input("\nChoose (1-9): ").strip()
        actions = {
            "1": lambda: show_tasks(data),
            "2": lambda: add_task(data),
            "3": lambda: anti_procrastination_coach(data),
            "4": lambda: start_focus_timer(data),
            "5": lambda: mark_done(data),
            "6": lambda: flashcards_or_quiz(data),
            "7": lambda: review_saved_decks(data),
            "8": lambda: log_bug_postmortem(data),
        }
        if choice == "9":
            print("Goodbye! ")
            break
        fn = actions.get(choice)
        if fn:
            fn()
        else:
            print("Enter 1-9.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n\nGoodbye! ")
