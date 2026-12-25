"""City autocomplete search: ranked prefix/alias/contains/fuzzy/pin."""
from app.cities import CITIES, search_cities


def names(q):
    return [c["name"] for c in search_cities(q)]


def test_city_list_expanded_with_pins():
    assert len(CITIES) >= 190
    hyd = next(c for c in CITIES if c["name"] == "Hyderabad")
    assert hyd["state"] == "Telangana" and hyd["pin"] == "500001"


def test_prefix_alias_contains():
    assert names("hyd")[0] == "Hyderabad"
    assert names("bang")[0] == "Bengaluru"
    assert names("bombay")[0] == "Mumbai"
    assert "Hyderabad" in names("derab")
    assert names("war")[0] == "Warangal"


def test_fuzzy_and_pincode_prefix():
    assert names("hyderbad")[0] == "Hyderabad"
    assert names("banglore")[0] == "Bengaluru"
    assert names("560")[0] == "Bengaluru"
    assert names("zzzz") == []
