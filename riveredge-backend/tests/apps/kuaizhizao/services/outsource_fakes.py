"""委外服务级测试共用的内存替身（无库）：filter / exclude / order_by / first / all / count / delete / update，
create 的入参按真实模型字段校验，新建的单据对后续查询可见。"""

from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock

from tortoise.queryset import Q

_NOW = datetime(2026, 12, 7, 15, 0, 0)
_MISSING = object()


def field_of(row, name):
    if isinstance(row, dict):
        return row.get(name, _MISSING)
    return getattr(row, name, _MISSING)


def _match_kw(row, key, expected) -> bool:
    name, _, op = key.partition("__")
    value = field_of(row, name)
    if value is _MISSING:
        return True  # 替身数据没带的字段不参与过滤
    if op == "in":
        return value in expected
    if op == "isnull":
        return (value is None) == bool(expected)
    if op == "icontains":
        return str(expected).lower() in str(value or "").lower()
    if op == "startswith":
        return str(value or "").startswith(str(expected))
    return value == expected


def _match_q(row, condition) -> bool:
    results = [_match_kw(row, key, expected) for key, expected in condition.filters.items()]
    results.extend(_match_q(row, child) for child in condition.children)
    return any(results) if condition.join_type == Q.OR else all(results)


class Query:
    def __init__(self, model, args=(), kwargs=None):
        self.model = model
        self.args = [a for a in args if isinstance(a, Q)]
        self.kwargs = dict(kwargs or {})
        self.excluded = []
        self.orders = []

    def filter(self, *args, **kwargs):
        self.args.extend(a for a in args if isinstance(a, Q))
        self.kwargs.update(kwargs)
        return self

    def exclude(self, **kwargs):
        self.excluded.append(dict(kwargs))
        return self

    def order_by(self, *args, **kwargs):
        self.orders.append(args)
        return self

    def limit(self, *args, **kwargs):
        return self

    def offset(self, *args, **kwargs):
        return self

    def select_for_update(self):
        return self

    def _rows(self):
        rows = [
            row
            for row in self.model.saved
            if all(_match_kw(row, key, expected) for key, expected in self.kwargs.items())
            and all(_match_q(row, condition) for condition in self.args)
            and not any(all(_match_kw(row, key, expected) for key, expected in ex.items()) for ex in self.excluded)
        ]
        for names in reversed(self.orders):
            for name in reversed(names):
                desc = name.startswith("-")
                attr = name.lstrip("-")
                rows.sort(key=lambda row: (field_of(row, attr) is _MISSING, field_of(row, attr)), reverse=desc)
        return rows

    async def first(self):
        rows = self._rows()
        return rows[0] if rows else None

    async def all(self):
        return self._rows()

    def __await__(self):
        return self.all().__await__()

    async def count(self):
        return len(self._rows())

    async def values_list(self, *args, **kwargs):
        rows = self._rows()
        if kwargs.get("flat"):
            return [field_of(row, args[0]) for row in rows]
        return [tuple(field_of(row, name) for name in args) for row in rows]

    async def values(self, *args, **kwargs):
        return [{name: field_of(row, name) for name in args} for row in self._rows()]

    async def update(self, **kwargs):
        self.model.updates.append(dict(kwargs))
        rows = self._rows()
        for row in rows:
            for key, value in kwargs.items():
                if isinstance(row, dict):
                    row[key] = value
                else:
                    setattr(row, key, value)
        return len(rows)

    async def delete(self):
        rows = self._rows()
        for row in rows:
            self.model.saved.remove(row)
        self.model.deleted.append(len(rows))
        return len(rows)


class FakeModel:
    real = None
    queries: list = []
    created: list = []
    saved: list = []
    updates: list = []
    deleted: list = []
    next_id = 1

    def __new__(cls, **kwargs):
        # 服务里构造未落库的行实例：给真实模型实例（行字段按真实模型校验）
        return cls.real(**kwargs)

    @classmethod
    def filter(cls, *args, **kwargs):
        query = Query(cls, args, kwargs)
        cls.queries.append(query)
        return query

    @classmethod
    async def get(cls, **kwargs):
        rows = [row for row in cls.saved if all(_match_kw(row, key, expected) for key, expected in kwargs.items())]
        if not rows:
            raise AssertionError(f"{cls.real.__name__}.get 没找到 {kwargs}")
        return rows[0]

    @classmethod
    async def get_or_none(cls, **kwargs):
        rows = [row for row in cls.saved if all(_match_kw(row, key, expected) for key, expected in kwargs.items())]
        return rows[0] if rows else None

    @classmethod
    def _blank(cls) -> dict:
        return {name: None for name in cls.real._meta.fields_db_projection}

    @classmethod
    def row(cls, **kwargs) -> SimpleNamespace:
        """一条已落库的替身行：真实模型的全部列都在（没给的为 None），与模型实例一样可以直接读属性。"""
        values = cls._blank()
        values.update(kwargs)
        return SimpleNamespace(**values)

    @classmethod
    async def create(cls, **kwargs):
        unknown = set(kwargs) - set(cls.real._meta.fields_db_projection)
        if unknown:
            raise AssertionError(f"{cls.real.__name__}.create 收到非模型字段: {sorted(unknown)}")
        cls.created.append(kwargs)
        values = cls._blank()
        values.update({"id": cls.next_id, "uuid": f"uuid-{cls.next_id}", "created_at": _NOW, "updated_at": _NOW})
        cls.next_id += 1
        values.update(kwargs)
        cls.saved.append(SimpleNamespace(**values))  # 新建的单据对后续查询可见
        return SimpleNamespace(refresh_from_db=AsyncMock(), **values)

    @classmethod
    def reset(cls):
        cls.queries = []
        cls.created = []
        cls.saved = []
        cls.updates = []
        cls.deleted = []
        cls.next_id = 1
