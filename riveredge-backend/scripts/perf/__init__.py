"""性能画像与门禁脚本（规范见 docs/notes/core-performance-contract.md）。

本包只在脚本进程内运行，不进入应用运行态；运行态的 SQL 审计见
``core/middleware/sql_audit.py``。
"""
