"""
用户模型模块

定义用户数据模型，用于用户认证和授权系统
"""

from typing import Optional

from tortoise import fields
from passlib.context import CryptContext

from infra.models.base import BaseModel


# 密码加密上下文（使用 pbkdf2_sha256，更好的跨平台兼容性）
pwd_context = CryptContext(
    schemes=["pbkdf2_sha256"],
    deprecated="auto",
    pbkdf2_sha256__default_rounds=30000
)


class User(BaseModel):
    """
    用户模型
    
    用于管理 SaaS 多组织系统中的用户信息。
    用户权限分为三个层级：
    1. **用户（普通用户）**：`is_infra_admin=False` 且 `is_tenant_admin=False` 且 `tenant_id` 不为空
    2. **组织管理员**：`is_tenant_admin=True` 且 `tenant_id` 不为空（`is_infra_admin=False`）
    3. **平台管理（系统级超级管理员）**：`is_infra_admin=True` 且 `tenant_id=None`（`is_tenant_admin=False`）
    
    普通用户和组织管理员必须属于某个组织（tenant_id），实现多组织数据隔离。
    平台管理可以跨组织访问和管理数据。
    同一组织内用户名必须唯一，平台管理用户名全局唯一。
    
    Attributes:
        id: 用户 ID（主键）
        tenant_id: 组织 ID（外键，关联到 infra_tenants 表，可为空用于平台管理）
        username: 用户名（组织内唯一，平台管理全局唯一）
        email: 用户邮箱（可选，符合中国用户使用习惯）
        password_hash: 密码哈希值（使用 pbkdf2_sha256 加密）
        full_name: 用户全名（可选）
        is_active: 是否激活
        is_infra_admin: 是否为平台管理（系统级超级管理员，需 tenant_id=None）
        is_tenant_admin: 是否为组织管理员（需 tenant_id 不为空）
        last_login: 最后登录时间（可选）
        created_at: 创建时间
        updated_at: 更新时间
    """

    id = fields.IntField(pk=True, description="用户 ID（主键）")
    tenant_id = fields.IntField(null=True, description="组织 ID（外键，关联到 infra_tenants 表，可为空用于平台管理）")
    username = fields.CharField(max_length=50, description="用户名（组织内唯一，平台管理全局唯一）")
    email = fields.CharField(max_length=255, null=True, description="用户邮箱（可选，符合中国用户使用习惯）")
    password_hash = fields.CharField(max_length=255, description="密码哈希值（使用 pbkdf2_sha256 加密）")
    full_name = fields.CharField(max_length=100, null=True, description="用户全名（可选）")
    is_active = fields.BooleanField(default=True, description="是否激活")
    is_infra_admin = fields.BooleanField(default=False, description="是否为平台管理（系统级超级管理员，需 tenant_id=None）")
    is_tenant_admin = fields.BooleanField(default=False, description="是否为组织管理员（需 tenant_id 不为空）")
    source = fields.CharField(max_length=50, null=True, description="用户来源（invite_code, personal, organization等）")
    last_login = fields.DatetimeField(null=True, description="最后登录时间（可选）")
    password_changed_at = fields.DatetimeField(null=True, description="登录密码最近修改时间")
    must_change_password = fields.BooleanField(default=False, description="下次登录须修改密码")
    # 多账户同实体：登录选组织弹窗 / 顶栏「默认」真源；同实体至多一行 True（服务层保证）
    is_login_default = fields.BooleanField(
        default=False,
        description="是否为该登录实体的默认进入组织",
    )
    
    # 扩展字段（账户管理模块）
    phone = fields.CharField(max_length=20, null=True, description="手机号（可选）")
    avatar = fields.CharField(max_length=36, null=True, description="头像文件UUID（关联文件管理，可选）")
    remark = fields.TextField(null=True, description="备注（可选）")
    
    # 个人资料字段（个人中心模块）
    bio = fields.TextField(null=True, description="个人简介（可选）")
    contact_info = fields.JSONField(null=True, description="联系方式（JSON格式，可选）")
    gender = fields.CharField(max_length=10, null=True, description="性别（可选，如：male, female, other）")
    employee_number = fields.CharField(
        max_length=50,
        null=True,
        description="金蝶人员工号（租户内唯一，外推 bizuser_number 真源）",
    )
    supervisor_id = fields.IntField(null=True, description="直接上级用户 ID（内部关联）")
    person_category = fields.CharField(
        max_length=32,
        null=True,
        description="人员类型（字典 user_person_category）",
    )
    employment_status = fields.CharField(
        max_length=32,
        null=True,
        description="人员使用状态（字典 user_employment_status）",
    )

    # 软删除字段
    deleted_at = fields.DatetimeField(null=True, description="删除时间（软删除）")
    
    # 外键关系：部门（ForeignKeyField 会自动创建 department_id 字段）
    # 注意：使用延迟导入避免循环依赖，在运行时动态解析
    # Tortoise ORM 会自动创建 department_id 字段并映射到数据库的 department_id 列
    department = fields.ForeignKeyField(
        "models.Department",  # Tortoise ORM 会自动解析为 core.models.Department
        related_name="users",
        on_delete=fields.SET_NULL,
        null=True,
        description="所属部门（外键关系，自动创建 department_id 字段）"
    )
    
    # 外键关系：职位（ForeignKeyField 会自动创建 position_id 字段）
    # 注意：使用延迟导入避免循环依赖，在运行时动态解析
    # Tortoise ORM 会自动创建 position_id 字段并映射到数据库的 position_id 列
    position = fields.ForeignKeyField(
        "models.Position",  # Tortoise ORM 会自动解析为 core.models.Position
        related_name="users",
        on_delete=fields.SET_NULL,
        null=True,
        description="所属职位（外键关系，自动创建 position_id 字段）"
    )
    
    # 多对多关系：用户-角色（通过 core_user_roles 表）
    # 注意：使用延迟导入避免循环依赖，在运行时动态解析
    roles = fields.ManyToManyField(
        "models.Role",  # Tortoise ORM 会自动解析为 core.models.Role
        related_name="users",
        through="core_user_roles",  # 中间表表名，见 UserRole.Meta.table
        # 注意：forward_key 指向“关联模型(Role)”在中间表中的列
        # backward_key 指向“当前模型(User)”在中间表中的列
        forward_key="role_id",
        backward_key="user_id",
        description="用户角色（多对多关系）"
    )
    
    class Meta:
        """
        模型元数据
        """
        table = "core_users"  # 表名必须包含模块前缀（core_ - 系统级后端）
        app = "models"  # 指定应用
        default_connection = "default"  # 明确指定默认连接
        indexes = [
            ("tenant_id",),           # 组织 ID 索引
            ("username",),            # 用户名索引
            ("tenant_id", "username"),  # 组织 ID + 用户名联合索引（组织内用户名唯一）
            ("is_infra_admin",),       # 平台管理索引
            ("department_id",),       # 部门 ID 索引（扩展字段）
            ("position_id",),         # 职位 ID 索引（扩展字段）
            ("phone",),               # 手机号索引（扩展字段）
        ]
        # 注意：系统级超级管理员（tenant_id=None）用户名全局唯一，由应用层保证
        # 组织内用户名唯一，由 unique_together 保证
        unique_together = [("tenant_id", "username")]  # 同一组织下用户名唯一
    
    def __str__(self) -> str:
        """
        返回用户的字符串表示
        
        Returns:
            str: 用户字符串表示
        """
        return f"<User(id={self.id}, username={self.username}, tenant_id={self.tenant_id})>"
    
    @staticmethod
    def hash_password(password: str) -> str:
        """
        加密密码

        使用 pbkdf2_sha256 算法加密密码，支持任意长度的密码。

        Args:
            password: 明文密码

        Returns:
            str: 加密后的密码哈希值

        Example:
            >>> hashed = User.hash_password("mypassword")
            >>> len(hashed) > 0
            True
        """
        # 使用pbkdf2_sha256算法，支持任意长度的密码
        return pwd_context.hash(password)
    
    def verify_password(self, password: str) -> bool:
        """
        验证密码
        
        验证提供的明文密码是否与存储的密码哈希值匹配。
        
        Args:
            password: 明文密码
            
        Returns:
            bool: 密码匹配返回 True，否则返回 False
            
        Example:
            >>> user = User(...)
            >>> user.password_hash = User.hash_password("mypassword")
            >>> user.verify_password("mypassword")
            True
            >>> user.verify_password("wrongpassword")
            False
        """
        return pwd_context.verify(password, self.password_hash)
    
    def is_infra_admin_user(self) -> bool:
        """
        判断是否为平台管理（系统级超级管理员）
        
        平台管理：is_infra_admin=True 且 tenant_id=None
        
        Returns:
            bool: 如果是平台管理返回 True，否则返回 False
        """
        return self.is_infra_admin and self.tenant_id is None
    
    def is_organization_admin(self) -> bool:
        """
        判断是否为组织管理员
        
        组织管理员：is_tenant_admin=True 且 tenant_id 不为空
        
        Returns:
            bool: 如果是组织管理员返回 True，否则返回 False
        """
        return self.is_tenant_admin and self.tenant_id is not None
    
    def is_regular_user(self) -> bool:
        """
        判断是否为普通用户
        
        普通用户：is_infra_admin=False 且 is_tenant_admin=False 且 tenant_id 不为空
        
        Returns:
            bool: 如果是普通用户返回 True，否则返回 False
        """
        return not self.is_infra_admin and not self.is_tenant_admin and self.tenant_id is not None
