from apps.haoligo.services.haier_iot.long_request_db import haier_iot_long_statement_timeout_ms


def test_haier_iot_long_statement_timeout_ms_default() -> None:
    assert haier_iot_long_statement_timeout_ms() == 280_000