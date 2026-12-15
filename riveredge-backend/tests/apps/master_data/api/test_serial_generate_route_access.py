"""单据规则发号认批号台账、序列号台账的生成权限。"""

from apps.master_data.api._master_data_route_access import resolve_master_data_required_codes


def test_serial_generate_requires_material_serial_execute():
    codes = resolve_master_data_required_codes(
        "material",
        "POST",
        "/api/v1/apps/master-data/materials/serials/generate",
    )
    assert codes == ["master-data:material-serial:execute"]


def test_batch_generate_requires_material_batch_execute():
    codes = resolve_master_data_required_codes(
        "material",
        "POST",
        "/api/v1/apps/master-data/materials/batches/generate",
    )
    assert codes == ["master-data:material-batch:execute"]


def test_serial_list_stays_on_material_read():
    codes = resolve_master_data_required_codes(
        "material",
        "GET",
        "/api/v1/apps/master-data/materials/serials",
    )
    assert codes == ["master-data:material:read"]
