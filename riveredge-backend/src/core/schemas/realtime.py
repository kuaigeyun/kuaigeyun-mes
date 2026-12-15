"""实时通道 API Schema。"""

from pydantic import BaseModel, Field


class RealtimeConfigResponse(BaseModel):
    enabled: bool = Field(description="是否启用实时推送")
    backend: str = Field(default="noop", description="noop | socketio")
    socket_path: str = Field(
        default="/socket.io",
        description="python-socketio 路径（backend=socketio 时使用）",
    )
