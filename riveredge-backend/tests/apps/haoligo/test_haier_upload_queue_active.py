"""上传队列快照：定时排空时的当前批次推断。"""

from apps.haoligo.services.haier_iot.haier_upload_queue_active import pick_active_queue_upload_member


def test_pick_active_skips_drained_batches():
    members = ((1, "B1", 100), (2, "B2", 1200))
    pending = {1: 0, 2: 800}
    active = pick_active_queue_upload_member(members=members, pending_by_batch_id=pending)
    assert active is not None
    assert active["batch_id"] == 2
    assert active["chunk_total"] == 3
    assert active["chunk_index"] == 2


def test_pick_active_returns_none_when_all_drained():
    members = ((1, "B1", 100),)
    pending = {1: 0}
    assert pick_active_queue_upload_member(members=members, pending_by_batch_id=pending) is None