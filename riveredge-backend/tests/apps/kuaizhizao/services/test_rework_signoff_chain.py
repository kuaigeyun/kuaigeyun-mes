from apps.kuaizhizao.constants.rework_signoff_chain import (
    chain_for_path,
)


def test_aa_chain_matches_customer_order():
    keys = [code for code, _name in chain_for_path("aa")]
    assert keys == [
        "sales",
        "quality",
        "manufacturing",
        "purchasing",
        "leader",
        "planning",
        "warehouse",
        "manufacturing_exec",
        "finance",
    ]


def test_ab_chain_inserts_rd_after_sales():
    keys = [code for code, _name in chain_for_path("ab")]
    assert keys[0:3] == ["sales", "rd", "quality"]
    assert "leader" in keys
