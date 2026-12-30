import ollama

response = ollama.chat(
    model="gemma4:e4b",
    messages=[
        {
            "role": "user",
            "content": "I'm procrastinating on studying for my exam. Give me one tiny 5-minute task to start right now.",
        }
    ],
)

print(response["message"]["content"])
