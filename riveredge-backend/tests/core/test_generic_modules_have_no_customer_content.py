"""隔离铁律的回归闸：通用模块的源码里不得出现某个定制客户的标识。

定制客户的流程、种子、页面只放在它自己的应用包里（定制仓）；通用应用与平台内核要给它留口子时，
走登记入口（approval_app_override 等），不在源码里写客户名字、客户路径或客户的审批步骤。
"""

from __future__ import annotations

import os
import re
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[2] / "src"

# 平台内核 + 官方通用应用（apps 下可能是符号链接，按解析后的真实目录扫；定制应用不在名单里）
GENERIC_PACKAGES = (
    "core",
    "infra",
    "server",
    "apps/common",
    "apps/industry_pack",
    "apps/kuaiplm",
    "apps/kuaioa",
    "apps/kuaizhizao",
    "apps/kuaicaiwu",
    "apps/master_data",
    "apps/kuaipd",
    "apps/kuaiai",
    "apps/kuaiconnect",
    "apps/kuaiems",
    "apps/kuaiiot",
    "apps/kuaiqms",
    "apps/kuaireport",
    "apps/kuaivision",
    "apps/ind_electronics",
    "apps/ind_foreign_trade",
    "apps/ind_mold",
    "apps/ind_relay",
    "apps/ind_spoke_wheel",
)

# (应用包名, 客户标识) —— 新增定制客户时在这里登记
CUSTOMER_MARKERS = (
    ("funide-oa", re.compile(r"funide|福尼特", re.IGNORECASE)),
    ("haoligo", re.compile(r"haoligo|haier|好力|海尔", re.IGNORECASE)),
)


@pytest.mark.parametrize("package", GENERIC_PACKAGES)
def test_generic_package_has_no_customer_markers(package: str):
    root = (SRC / package).resolve()
    if not root.is_dir():
        pytest.skip(f"当前工作区没有组装 {package}")
    offenders: list[str] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d != "__pycache__"]
        for filename in filenames:
            if not filename.endswith(".py"):
                continue
            path = Path(dirpath) / filename
            for lineno, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
                for customer, marker in CUSTOMER_MARKERS:
                    if marker.search(line):
                        offenders.append(f"[{customer}] {path.relative_to(root).as_posix()}:{lineno}: {line.strip()}")
    assert not offenders, (
        "通用模块里出现了定制客户的内容，应放进该客户自己的应用包：\n" + "\n".join(offenders)
    )
