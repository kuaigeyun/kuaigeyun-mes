"""实时通道配置。"""

from fastapi import APIRouter

from core.schemas.realtime import RealtimeConfigResponse
from core.services.realtime.publisher import realtime_backend, realtime_enabled
from infra.config.infra_config import infra_settings

router = APIRouter(prefix="/realtime", tags=["Core - Realtime"])


@router.get("/config", response_model=RealtimeConfigResponse)
async def get_realtime_config() -> RealtimeConfigResponse:
    backend = realtime_backend()
    enabled = realtime_enabled()
    return RealtimeConfigResponse(
        enabled=enabled,
        backend=backend if enabled else "noop",
        socket_path=(infra_settings.REALTIME_SOCKET_PATH or "/socket.io").strip()
        or "/socket.io",
    )
