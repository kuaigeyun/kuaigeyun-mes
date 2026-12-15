"""会计科目编码规则与级次解析。"""

from apps.kuaicaiwu.services.gl.coa_service import CoaService
from apps.kuaizhizao.finance.services.gl.coa_service import (
    allows_account_field_change_with_activity,
)


def test_allows_turn_off_aux_with_activity_not_turn_on_or_code():
    assert allows_account_field_change_with_activity("aux_customer", True, False) is True
    assert allows_account_field_change_with_activity("aux_customer", False, True) is False
    assert allows_account_field_change_with_activity("account_code", "6001", "6002") is False


def test_code_lengths_from_rule_default():
    assert CoaService.code_lengths_from_rule("4-2-2-2") == [4, 6, 8, 10]


def test_code_lengths_from_rule_custom():
    assert CoaService.code_lengths_from_rule("4-3-3") == [4, 7, 10]


def test_cas_manufacturing_cost_accounts_sequential():
    from apps.kuaicaiwu.services.gl.coa_templates import COA_TEMPLATES

    codes = [
        row["account_code"]
        for row in COA_TEMPLATES["cas_manufacturing"]["accounts"]
        if row.get("account_type") == "cost"
    ]
    assert codes == ["5001", "5101", "5201", "5301", "5401", "5402", "5403"]


def test_cas_core_includes_1001_cash():
    from apps.kuaizhizao.finance.services.gl.coa_templates import COA_TEMPLATES

    codes = [row["account_code"] for row in COA_TEMPLATES["cas_manufacturing"]["accounts"]]
    assert codes[0] == "1001"
    assert COA_TEMPLATES["cas_manufacturing"]["accounts"][0]["account_name"] == "库存现金"


def test_cas_core_equity_includes_4102():
    from apps.kuaicaiwu.services.gl.coa_templates import COA_TEMPLATES

    equity_codes = [
        row["account_code"]
        for row in COA_TEMPLATES["cas_manufacturing"]["accounts"]
        if row.get("account_type") == "equity"
    ]
    assert "4102" in equity_codes
    idx_4101 = equity_codes.index("4101")
    idx_4102 = equity_codes.index("4102")
    idx_4103 = equity_codes.index("4103")
    assert idx_4101 < idx_4102 < idx_4103
