"""
权限版本服务

权限版本号每个鉴权请求都要读一次（有效访问缓存按它分桶）。进程内缓存 access_l1_ttl 秒：
bump 在本进程立即生效；其它进程最迟一个 TTL 后看到新版本（规范：权限类 L1 = 5 秒）。
"""

from tortoise.exceptions import IntegrityError

from core.models.permission_version import PermissionVersion
from core.security.ttl_lru_cache import TtlLruCache
from core.utils.process_cache import register_process_cache
from infra.infrastructure.cache.cache import access_l1_ttl

_version_l1: TtlLruCache[int] = TtlLruCache(max_size=4096)


def invalidate_permission_version_cache() -> None:
    _version_l1.clear()


register_process_cache("permission_version", invalidate_permission_version_cache)


class PermissionVersionService:
    @staticmethod
    def _l1_key(tenant_id: int, user_id: int | None) -> str:
        return f"{int(tenant_id)}:{int(user_id) if user_id is not None else 0}"

    @staticmethod
    def _remember(key: str, version: int) -> None:
        ttl = access_l1_ttl()
        if ttl > 0:
            _version_l1.set(key, version, ttl_seconds=ttl)
        else:
            _version_l1.delete(key)

    @staticmethod
    async def _resolve_record(tenant_id: int, user_id: int | None) -> PermissionVersion | None:
        """取当前有效记录；若历史重复则保留最高 version 并删除多余行。"""
        rows = (
            await PermissionVersion.filter(tenant_id=tenant_id, user_id=user_id)
            .order_by("-version", "-id")
            .all()
        )
        if not rows:
            return None
        keep = rows[0]
        if len(rows) > 1:
            await PermissionVersion.filter(id__in=[r.id for r in rows[1:]]).delete()
        return keep

    @staticmethod
    async def get_version(tenant_id: int, user_id: int | None = None) -> int:
        key = PermissionVersionService._l1_key(tenant_id, user_id)
        hit = _version_l1.get(key)
        if hit is not None:
            return hit
        record = await PermissionVersionService._resolve_record(tenant_id, user_id)
        version = record.version if record else 1
        PermissionVersionService._remember(key, version)
        return version

    @staticmethod
    async def bump(tenant_id: int, user_id: int | None = None) -> int:
        key = PermissionVersionService._l1_key(tenant_id, user_id)
        record = await PermissionVersionService._resolve_record(tenant_id, user_id)
        if not record:
            try:
                record = await PermissionVersion.create(
                    tenant_id=tenant_id,
                    user_id=user_id,
                    version=2,
                )
                PermissionVersionService._remember(key, record.version)
                return record.version
            except IntegrityError:
                # 并发创建或唯一索引冲突：再取一次后递增
                record = await PermissionVersionService._resolve_record(tenant_id, user_id)
                if not record:
                    raise
        record.version += 1
        await record.save()
        PermissionVersionService._remember(key, record.version)
        return record.version
