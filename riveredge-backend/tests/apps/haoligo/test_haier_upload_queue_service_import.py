"""队列服务模块须可被定时任务加载，不得 api↔service 循环导入。"""


def test_haier_upload_scheduler_importable():
    from apps.haoligo.services.haier_iot.haier_upload_scheduler import run_haier_supplier_upload_job

    assert callable(run_haier_supplier_upload_job)


def test_haier_upload_queue_snapshot_builder_importable():
    from apps.haoligo.services.haier_iot.haier_upload_queue_service import build_haier_upload_queue_snapshot

    assert callable(build_haier_upload_queue_snapshot)