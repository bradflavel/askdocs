from app.chat.routes import _strip_invalid_citations


def test_valid_citations_are_kept():
    text = "SQuAD 2.0 [chunk:7]. F1 was 89.3 [chunk:8]."
    assert _strip_invalid_citations(text, {7, 8}) == text


def test_invalid_citation_is_removed_with_its_leading_space():
    text = "SQuAD 2.0 [chunk:999999]. F1 was 89.3 [chunk:8]."
    assert _strip_invalid_citations(text, {8}) == "SQuAD 2.0. F1 was 89.3 [chunk:8]."


def test_adjacent_valid_and_invalid_citations():
    text = "Both [chunk:7][chunk:999] and [chunk:999] [chunk:8]\nNext line"
    assert _strip_invalid_citations(text, {7, 8}) == "Both [chunk:7] and [chunk:8]\nNext line"


def test_no_allowed_ids_strips_everything():
    assert _strip_invalid_citations("Claim [chunk:1] [chunk:2].", set()) == "Claim."
