"""后端性能门禁入口：零容忍项不通过即退出码 1，棘轮项只报告。

用法::

    python scripts/perf/gate.py            # 发版脚本推送前调用；本地提交前也可手动跑
    python scripts/perf/gate.py --list     # 带明细

零容忍（阻断）:
    - 分页参数缺上限：新文件出现、或存量文件比基线多
    - 新增的带分页接口没有在 tests/perf 登记查询预算测试

棘轮（只报告，基线只降不升）:
    - 循环内查库（N+1 形态）对基线
    - 分页上限超过 200

不在门禁里的：逐请求 SQL 画像（req_profile.py --check）需要登录态与数据库，发版前手动执行。
"""

from __future__ import annotations

import argparse
import contextlib
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import scan_api_limits  # noqa: E402
import scan_n_plus_one  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="后端性能门禁")
    parser.add_argument("--list", action="store_true", help="带明细输出")
    parser.add_argument("--strict-n-plus-one", action="store_true", help="循环内查库回升也阻断（默认只报告）")
    args = parser.parse_args(argv)
    extra = ["--list"] if args.list else []

    print("═" * 72)
    print("① 分页上限（缺上限：零容忍；超过 200：棘轮）")
    print("═" * 72)
    code_limits = scan_api_limits.main(extra)

    print()
    print("═" * 72)
    print("② 循环内查库（N+1 形态，棘轮报告）")
    print("═" * 72)
    # 棘轮脚本在回升时会打印很长的文件清单；门禁里默认只留摘要，完整清单用 --list
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        code_n_plus_one = scan_n_plus_one.main(extra)
    lines = buffer.getvalue().splitlines()
    shown = lines if args.list else lines[:8]
    for line in shown:
        print(line)
    if len(lines) > len(shown):
        print(f"   ……（另有 {len(lines) - len(shown)} 行，--list 查看全部）")

    print()
    if code_limits:
        print("❌ 性能门禁未通过：见上面的「阻断」项")
        return 1
    if args.strict_n_plus_one and code_n_plus_one:
        print("❌ 性能门禁未通过：循环内查库比基线回升")
        return 1
    print("✅ 性能门禁通过（棘轮项的回升见上方报告）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
