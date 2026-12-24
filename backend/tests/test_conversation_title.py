from app.chat.routes import MAX_AUTO_TITLE_LENGTH, _title_from_question


def test_short_question_is_used_as_is():
    assert _title_from_question("Who are the authors?") == "Who are the authors?"


def test_whitespace_is_collapsed():
    assert _title_from_question("Who are\n  the authors?") == "Who are the authors?"


def test_long_question_is_trimmed():
    title = _title_from_question("What dataset is used " * 10)
    assert len(title) <= MAX_AUTO_TITLE_LENGTH
    assert title.startswith("What dataset is used")
    assert title.endswith("\u2026")
