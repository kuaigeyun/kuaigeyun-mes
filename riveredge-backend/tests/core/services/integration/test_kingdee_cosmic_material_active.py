from core.services.integration.kingdee_cosmic_material_active import (
    filter_cosmic_material_rows_active,
    is_cosmic_material_row_active,
)


def test_is_cosmic_material_row_active():
    assert is_cosmic_material_row_active({"enable": "1", "status": "C"})
    assert not is_cosmic_material_row_active({"enable": "0", "status": "C"})
    assert not is_cosmic_material_row_active({"enable": "1", "status": "A"})


def test_filter_cosmic_material_rows_active():
    rows = [
        {"number": "A", "enable": "1", "status": "C"},
        {"number": "B", "enable": "0", "status": "C"},
    ]
    assert len(filter_cosmic_material_rows_active(rows)) == 1
