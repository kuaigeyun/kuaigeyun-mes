/**
 * 制造业相关图标工具
 *
 * 左侧菜单使用 Lucide 图标；仅按需导入预置表，避免 `import *` 打进主 vendor。
 * 未知名称禁止回退 DynamicIcon / Factory — 须改 manifest 为 ManufacturingIcons 键。
 */

import React from 'react';
import {
  Activity,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowDownCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpCircle,
  ArrowUpFromLine,
  Award,
  Banknote,
  Barcode,
  BarChart3,
  BarChartBig,
  Bell,
  BellElectric,
  Book,
  BookMarked,
  BookOpen,
  Bot,
  Box,
  Boxes,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  CalendarClock,
  CalendarDays,
  Car,
  ChartNoAxesCombined,
  ChartPie,
  Check,
  CheckCircle,
  CheckCircle2,
  CircleCheckBig,
  ClipboardCheck,
  ClipboardList,
  ClipboardPenLine,
  Clock,
  Cloud,
  Code,
  Cog,
  Compass,
  Construction,
  Cpu,
  CreditCard,
  Crown,
  Database,
  DollarSign,
  Download,
  Edit,
  Eye,
  EyeOff,
  Factory,
  FileBarChart,
  FileCheck,
  FileCode,
  FileEdit,
  FileImage,
  FileMinus,
  FilePenLine,
  FilePlus,
  FilePlus2,
  FileSearch,
  FileSpreadsheet,
  FileStack,
  FileText,
  Filter,
  Flag,
  Flame,
  FlaskConical,
  Folder,
  FolderKanban,
  FolderOpen,
  Gauge,
  GitBranch,
  Globe,
  Globe2,
  Grid,
  Hammer,
  Handshake,
  HardDrive,
  HardDriveUpload,
  HardHat,
  Headphones,
  HelpCircle,
  History,
  Home,
  Inbox,
  Info,
  Key,
  Languages,
  Layers,
  Layers2,
  Layout,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LineChart,
  List,
  ListChecks,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Map,
  MapPin,
  MapPinned,
  Menu,
  MessageSquareWarning,
  Minus,
  Monitor,
  Moon,
  MoreHorizontal,
  MoreVertical,
  Navigation,
  Network,
  NotebookText,
  Package,
  PackageMinus,
  PackagePlus,
  PauseOctagon,
  Pencil,
  Phone,
  PieChart,
  Pin,
  PinOff,
  PlayCircle,
  Plus,
  Printer,
  Radar,
  Receipt,
  RefreshCw,
  RotateCcw,
  Ruler,
  ScanLine,
  ScrollText,
  Search,
  Server,
  Settings,
  Settings2,
  Shapes,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  SortAsc,
  SortDesc,
  Sparkles,
  Star,
  Store,
  Sun,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Truck,
  Tv,
  Unlock,
  Upload,
  User,
  UserCircle,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  Waypoints,
  Workflow,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

/** lucide-react 组件 → PascalCase 名（供 Morphicons 取 IconNode）
 * 注意：本文件从 lucide-react 导入了图标 `Map`，会遮蔽全局 Map；须用 globalThis.Map。
 */
const LUCIDE_COMPONENT_TO_PASCAL = new globalThis.Map<React.ComponentType<any>, string>();

const LUCIDE_BY_NAME: Record<string, React.ComponentType<any>> = {
  Activity,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowDownCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpCircle,
  ArrowUpFromLine,
  Award,
  Banknote,
  Barcode,
  BarChart3,
  BarChartBig,
  Bell,
  BellElectric,
  Book,
  BookMarked,
  BookOpen,
  Bot,
  Box,
  Boxes,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  CalendarClock,
  CalendarDays,
  Car,
  ChartNoAxesCombined,
  ChartPie,
  Check,
  CheckCircle,
  CheckCircle2,
  CircleCheckBig,
  ClipboardCheck,
  ClipboardList,
  ClipboardPenLine,
  Clock,
  Cloud,
  Code,
  Cog,
  Compass,
  Construction,
  Cpu,
  CreditCard,
  Crown,
  Database,
  DollarSign,
  Download,
  Edit,
  Eye,
  EyeOff,
  Factory,
  FileBarChart,
  FileCheck,
  FileCode,
  FileEdit,
  FileImage,
  FileMinus,
  FilePenLine,
  FilePlus,
  FilePlus2,
  FileSearch,
  FileSpreadsheet,
  FileStack,
  FileText,
  Filter,
  Flag,
  Flame,
  FlaskConical,
  Folder,
  FolderKanban,
  FolderOpen,
  Gauge,
  GitBranch,
  Globe,
  Globe2,
  Grid,
  Hammer,
  Handshake,
  HardDrive,
  HardDriveUpload,
  HardHat,
  Headphones,
  HelpCircle,
  History,
  Home,
  Inbox,
  Info,
  Key,
  Languages,
  Layers,
  Layers2,
  Layout,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LineChart,
  List,
  ListChecks,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Map,
  MapPin,
  MapPinned,
  Menu,
  MessageSquareWarning,
  Minus,
  Monitor,
  Moon,
  MoreHorizontal,
  MoreVertical,
  Navigation,
  Network,
  NotebookText,
  Package,
  PackageMinus,
  PackagePlus,
  PauseOctagon,
  Pencil,
  Phone,
  PieChart,
  Pin,
  PinOff,
  PlayCircle,
  Plus,
  Printer,
  Radar,
  Receipt,
  RefreshCw,
  RotateCcw,
  Ruler,
  ScanLine,
  ScrollText,
  Search,
  Server,
  Settings,
  Settings2,
  Shapes,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  SortAsc,
  SortDesc,
  Sparkles,
  Star,
  Store,
  Sun,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Truck,
  Tv,
  Unlock,
  Upload,
  User,
  UserCircle,
  UserCog,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  Waypoints,
  Workflow,
  Wrench,
  X,
  XCircle,
  Zap,
};

for (const [pascal, Comp] of Object.entries(LUCIDE_BY_NAME)) {
  LUCIDE_COMPONENT_TO_PASCAL.set(Comp, pascal);
}

/**
 * 仅从 ManufacturingIcons 预置表取组件；未登记键返回 null（禁止 DynamicIcon / Factory 兜底）。
 * 兼容 manifest/库表中的 Lucide PascalCase（如 LayoutDashboard → layoutDashboard / shield-check）。
 */
export function resolveMenuIconComponent(iconKey: string): React.ComponentType<any> | null {
  const trimmed = iconKey.trim();
  if (!trimmed) return null;
  const candidates = [trimmed];
  if (/^[A-Z]/.test(trimmed) && !trimmed.includes('-') && !trimmed.includes('_')) {
    const camel = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
    if (camel !== trimmed) candidates.push(camel);
    const kebab = trimmed.replace(/([a-z\d])([A-Z])/g, '$1-$2').toLowerCase();
    if (!candidates.includes(kebab)) candidates.push(kebab);
  }
  for (const key of candidates) {
    const hit = ManufacturingIcons[key as keyof typeof ManufacturingIcons];
    if (hit) return hit;
  }
  return null;
}

/** 菜单键 → Lucide PascalCase（Morphicons IconNode 查找） */
export function resolveMenuIconLucidePascalName(iconKey: string): string | null {
  const Comp = resolveMenuIconComponent(iconKey);
  if (!Comp) return null;
  return LUCIDE_COMPONENT_TO_PASCAL.get(Comp) ?? null;
}

/** lucide-react 组件 → PascalCase */
export function resolveLucidePascalFromComponent(
  Comp: React.ComponentType<any> | null | undefined,
): string | null {
  if (!Comp) return null;
  return LUCIDE_COMPONENT_TO_PASCAL.get(Comp) ?? null;
}

/** 仅供 ManufacturingIcons 表内绑定 Lucide 组件；未知名在模块加载时抛错。 */
function getLucideIcon(iconName: string): React.ComponentType<any> {
  const direct = LUCIDE_BY_NAME[iconName];
  if (direct) return direct;

  const pascalCaseName = iconName
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
  const fromPascal = LUCIDE_BY_NAME[pascalCaseName];
  if (fromPascal) return fromPascal;

  throw new Error(
    `[ManufacturingIcons] Lucide 组件 "${iconName}" 未导入 LUCIDE_BY_NAME。禁止 DynamicIcon 兜底。`,
  );
}

export const ManufacturingIcons = {
  // 工厂和设备
  factory: getLucideIcon('Factory'),
  manufacturing: getLucideIcon('Factory'),
  industry: getLucideIcon('Factory'),
  building: getLucideIcon('Building2'),
  factoryBuilding: getLucideIcon('Building2'),
  
  // 机器和设备
  machine: getLucideIcon('Cog'),
  equipment: getLucideIcon('Cog'),
  gear: getLucideIcon('Cog'),
  cogs: getLucideIcon('Settings'), // Lucide 没有 Cogs，使用 Settings 替代
  robot: getLucideIcon('Bot'), // Lucide 没有 Robot，使用 Bot 替代
  automation: getLucideIcon('Bot'),
  
  // 工具和维修
  tool: getLucideIcon('Wrench'), // Lucide 没有 Tool，使用 Wrench 替代
  tools: getLucideIcon('Wrench'),
  toolbox: getLucideIcon('Wrench'), // Lucide 没有 Tool，使用 Wrench 替代
  wrench: getLucideIcon('Wrench'),
  hammer: getLucideIcon('Hammer'),
  maintenance: getLucideIcon('Wrench'),
  repair: getLucideIcon('Hammer'),
  ruler: getLucideIcon('Ruler'),
  measuringInstrument: getLucideIcon('Ruler'),
  
  // 生产线和装配
  productionLine: getLucideIcon('Settings'), // Lucide 没有 Cogs，使用 Settings 替代
  assembly: getLucideIcon('Settings'),
  conveyorBelt: getLucideIcon('Settings'),
  production: getLucideIcon('TrendingUp'),
  workflow: getLucideIcon('Workflow'), // 工作流/工艺路线
  process: getLucideIcon('Workflow'), // 工艺管理
  gitBranch: getLucideIcon('GitBranch'), // 快协同/供应链协同
  sparkles: getLucideIcon('Sparkles'), // KU-AI/智能建议
  radar: getLucideIcon('Radar'), // KU-AI 智能运营
  'triangle-alert': getLucideIcon('AlertTriangle'), // KU-AI 异常感知
  'alert-triangle': getLucideIcon('AlertTriangle'),
  layers: getLucideIcon('Layers'), // 快研发/产品生命周期 / 行业包
  wheel: getLucideIcon('LifeBuoy'), // 辐条轮毂（manifest icon 别名）
  aim: getLucideIcon('Target'), // 瞄准/同心度调试（manifest icon 别名）
  
  // 仓储和物流
  warehouse: getLucideIcon('Warehouse'),
  storage: getLucideIcon('Warehouse'),
  inventory: getLucideIcon('Box'),
  package: getLucideIcon('Package'),
  box: getLucideIcon('Box'),
  pallet: getLucideIcon('Box'),
  storagePallet: getLucideIcon('Box'),
  
  // 运输和配送
  truck: getLucideIcon('Truck'),
  truckLoading: getLucideIcon('Truck'),
  truckMoving: getLucideIcon('Truck'),
  truckPickup: getLucideIcon('Truck'),
  shipping: getLucideIcon('Truck'),
  shippingFast: getLucideIcon('Truck'),
  
  // 能源和动力
  power: getLucideIcon('Zap'),
  electricity: getLucideIcon('Zap'),
  bolt: getLucideIcon('Zap'),
  
  // 化学和实验室
  chemical: getLucideIcon('FlaskConical'),
  lab: getLucideIcon('FlaskConical'),
  flask: getLucideIcon('FlaskConical'),
  furnace: getLucideIcon('Flame'),
  fire: getLucideIcon('Flame'),
  
  // 电子和芯片
  electronics: getLucideIcon('Cpu'),
  microchip: getLucideIcon('Cpu'),
  cpu: getLucideIcon('Cpu'),
  chip: getLucideIcon('Cpu'),
  barcode: getLucideIcon('Barcode'),

  // 安全和质量
  safety: getLucideIcon('HardHat'),
  hardHat: getLucideIcon('HardHat'),
  quality: getLucideIcon('Shield'), // 质量 - 使用盾牌图标（保持向后兼容）
  shield: getLucideIcon('Shield'), // 角色/权限/安全 - 统一使用盾牌图标
  inspection: getLucideIcon('ClipboardCheck'),
  
  // 订单和交付
  order: getLucideIcon('FileText'),
  delivery: getLucideIcon('Receipt'),
  receipt: getLucideIcon('Receipt'),
  invoice: getLucideIcon('FileText'),
  shoppingCart: getLucideIcon('ShoppingCart'),
  shoppingBag: getLucideIcon('ShoppingBag'),
  
  // 分析和报告
  analytics: getLucideIcon('BarChart3'),
  report: getLucideIcon('PieChart'),
  chartLine: getLucideIcon('TrendingUp'),
  trendingUp: getLucideIcon('TrendingUp'), // 销售增长/趋势上升
  chartBar: getLucideIcon('BarChart3'),
  chartPie: getLucideIcon('PieChart'),
  
  // 清单和检查
  checklist: getLucideIcon('ClipboardList'),
  clipboardCheck: getLucideIcon('ClipboardCheck'),
  clipboardList: getLucideIcon('ClipboardList'),
  
  // 状态图标
  checkCircle: getLucideIcon('CheckCircle2'),
  timesCircle: getLucideIcon('XCircle'),
  exclamationTriangle: getLucideIcon('AlertTriangle'),
  
  // 设置和配置
  mdSettings: getLucideIcon('Settings'),
  mdConfiguration: getLucideIcon('Settings2'),
  mdPrecision: getLucideIcon('Cog'),
  mdFactory: getLucideIcon('Factory'),
  mdManufacturing: getLucideIcon('Factory'),
  mdBuild: getLucideIcon('Construction'),
  mdMaintenance: getLucideIcon('Wrench'),
  mdConstruction: getLucideIcon('Construction'),
  mdWorkshop: getLucideIcon('Construction'),
  mdEngineering: getLucideIcon('Cog'),
  mdDesign: getLucideIcon('Cog'),
  mdPrecisionManufacturing: getLucideIcon('Cog'),
  
  // 通用图标映射（用于替代 Ant Design Icons）
  gauge: getLucideIcon('Gauge'),
  dashboard: getLucideIcon('Gauge'), // 使用工业仪表盘图标，更符合制造业
  user: getLucideIcon('User'),
  users: getLucideIcon('Users'),
  team: getLucideIcon('Users'),
  userSwitch: getLucideIcon('UserCog'),
  crown: getLucideIcon('Crown'),
  appstore: getLucideIcon('Factory'), // MES 系统使用工厂图标，更工业
  control: getLucideIcon('Cog'), // 系统配置使用齿轮图标，更工业
  shop: getLucideIcon('Store'),
  database: getLucideIcon('Database'),
  monitor: getLucideIcon('Monitor'),
  smartphone: getLucideIcon('Smartphone'),
  global: getLucideIcon('Globe'),
  api: getLucideIcon('Network'),
  code: getLucideIcon('Code'),
  printer: getLucideIcon('Printer'),
  history: getLucideIcon('History'),
  calendar: getLucideIcon('Calendar'),
  playCircle: getLucideIcon('PlayCircle'),
  inbox: getLucideIcon('Inbox'),
  bell: getLucideIcon('Bell'),
  mail: getLucideIcon('Mail'),
  login: getLucideIcon('LogIn'),
  logout: getLucideIcon('LogOut'),
  list: getLucideIcon('List'),
  fileCode: getLucideIcon('FileCode'),
  key: getLucideIcon('Key'),
  globe2: getLucideIcon('Globe2'),
  activity: getLucideIcon('Activity'),
  server: getLucideIcon('Server'),
  languages: getLucideIcon('Languages'), // 语言管理
  bookOpen: getLucideIcon('BookOpen'), // 数据字典/书籍
  userCircle: getLucideIcon('UserCircle'), // 个人中心
  hardDrive: getLucideIcon('HardDrive'), // 数据备份/存储
  network: getLucideIcon('Network'), // API/网络接口
  fileText: getLucideIcon('FileText'), // 模板/文件
  'file-text': getLucideIcon('FileText'), // 历史库表/旧 manifest kebab 键，与 fileText 同图
  fileImage: getLucideIcon('FileImage'), // 主数据工程图纸
  fileSpreadsheet: getLucideIcon('FileSpreadsheet'), // 报表中心 - 表格图标
  fileBarChart: getLucideIcon('FileBarChart'), // 自制报表 - 报表/图表图标（与仪表盘、大屏中心区分）
  logIn: getLucideIcon('LogIn'), // 登录日志
  userCog: getLucideIcon('UserCog'), // 用户管理/角色管理
  
  // 增强工业关联度的图标
  industrialDashboard: getLucideIcon('Gauge'), // 工业仪表盘
  mesSystem: getLucideIcon('Factory'), // MES 制造执行系统
  systemConfig: getLucideIcon('Cog'), // 系统配置（齿轮）
  Setting: getLucideIcon('Settings'), // 历史落库 PascalCase，与 systemConfig 同语义
  briefcase: getLucideIcon('Briefcase'), // 轻办公
  operationsCenter: getLucideIcon('Factory'), // 运营中心（工厂）
  
  // 新增图标映射
  search: getLucideIcon('Search'),
  edit: getLucideIcon('Edit'),
  'file-check': getLucideIcon('FileCheck'),
  'rotate-ccw': getLucideIcon('RotateCcw'),
  'arrow-down-circle': getLucideIcon('ArrowDownCircle'),
  'arrow-up-circle': getLucideIcon('ArrowUpCircle'),
  'map-pin': getLucideIcon('MapPin'),
  'user-plus': getLucideIcon('UserPlus'),
  funnel: getLucideIcon('Filter'),
  funnelPlot: getLucideIcon('Filter'),
  headphones: getLucideIcon('Headphones'),
  pencil: getLucideIcon('Pencil'),
  book: getLucideIcon('Book'),
  'book-open': getLucideIcon('BookOpen'),
  'refresh-cw': getLucideIcon('RefreshCw'),
  'rotate-cw': getLucideIcon('RotateCcw'), // 顺时针旋转（委外物料）
  download: getLucideIcon('Download'),
  upload: getLucideIcon('Upload'),
  'arrow-down-to-line': getLucideIcon('ArrowDownToLine'), // 入库（向下箭头到线）
  'arrow-up-from-line': getLucideIcon('ArrowUpFromLine'), // 出库（向上箭头从线）
  'arrow-left-right': getLucideIcon('ArrowLeftRight'), // 调拨
  'file-search': getLucideIcon('FileSearch'),
  'file-edit': getLucideIcon('FileEdit'),
  'file-plus': getLucideIcon('FilePlus'),
  'file-minus': getLucideIcon('FileMinus'),
  folder: getLucideIcon('Folder'),
  'folder-open': getLucideIcon('FolderOpen'),
  grid: getLucideIcon('Grid'),
  layout: getLucideIcon('Layout'),
  'layout-grid': getLucideIcon('LayoutGrid'),
  layoutDashboard: getLucideIcon('LayoutDashboard'), // 大屏/看板布局
  target: getLucideIcon('Target'),
  award: getLucideIcon('Award'),
  star: getLucideIcon('Star'),
  check: getLucideIcon('Check'),
  x: getLucideIcon('X'),
  plus: getLucideIcon('Plus'),
  minus: getLucideIcon('Minus'),
  'arrow-right': getLucideIcon('ArrowRight'),
  'arrow-left': getLucideIcon('ArrowLeft'),
  'arrow-up': getLucideIcon('ArrowUp'),
  'arrow-down': getLucideIcon('ArrowDown'),
  eye: getLucideIcon('Eye'),
  'eye-off': getLucideIcon('EyeOff'),
  lock: getLucideIcon('Lock'),
  unlock: getLucideIcon('Unlock'),
  'shield-check': getLucideIcon('ShieldCheck'),
  'shield-alert': getLucideIcon('ShieldAlert'),
  'shield-off': getLucideIcon('ShieldOff'),
  'alert-circle': getLucideIcon('AlertCircle'),
  info: getLucideIcon('Info'),
  'help-circle': getLucideIcon('HelpCircle'),
  'check-circle': getLucideIcon('CheckCircle'),
  clock: getLucideIcon('Clock'),
  timer: getLucideIcon('Timer'),
  'calendar-days': getLucideIcon('CalendarDays'),
  sun: getLucideIcon('Sun'),
  moon: getLucideIcon('Moon'),
  home: getLucideIcon('Home'),
  home2: getLucideIcon('Home'), // 使用 Home 替代 Home2
  navigation: getLucideIcon('Navigation'),
  navigation2: getLucideIcon('Navigation'), // 使用 Navigation 替代 Navigation2
  compass: getLucideIcon('Compass'),
  map: getLucideIcon('Map'),
  'map-pinned': getLucideIcon('MapPinned'),
  location: getLucideIcon('MapPin'), // 使用 MapPin 替代 Location
  location2: getLucideIcon('MapPin'), // 使用 MapPin 替代 Location2
  pin: getLucideIcon('Pin'),
  'pin-off': getLucideIcon('PinOff'),
  flag: getLucideIcon('Flag'),
  filter: getLucideIcon('Filter'),
  'sort-asc': getLucideIcon('SortAsc'),
  'sort-desc': getLucideIcon('SortDesc'),
  'more-horizontal': getLucideIcon('MoreHorizontal'),
  'more-vertical': getLucideIcon('MoreVertical'),
  menu: getLucideIcon('Menu'),
  'menu-square': getLucideIcon('Menu'), // 使用 Menu 替代 MenuSquare
  
  // 应用图标映射
  // 注意：已移除 dollar 图标，使用更通用的图标（如 Calculator, TrendingUp 等）
  schedule: getLucideIcon('Calendar'), // APS 排程
  certificate: getLucideIcon('Award'), // 认证
  'customer-service': getLucideIcon('Phone'), // CRM 客户服务
  customerService: getLucideIcon('Headphones'), // 售后服务（manifest camelCase 兼容）
  thunderbolt: getLucideIcon('Zap'), // EMS 能源管理
  trophy: getLucideIcon('Trophy'), // EPM 企业绩效
  'cloud-server': getLucideIcon('Cloud'), // IOT 物联网
  experiment: getLucideIcon('FlaskConical'), // LIMS/PDM 实验/研发（使用已有的 FlaskConical）
  calculator: getLucideIcon('Calculator'), // 成本管理/MRP - 使用计算器图标（通用，不含货币符号）
  wallet: getLucideIcon('Wallet'), // 财务管理 - 使用钱包图标
  audit: getLucideIcon('FileCheck'), // 税务管理（进项认证/台账，不用带货币符号的 Receipt）
  scanLine: getLucideIcon('ScanLine'),
  banknote: getLucideIcon('Banknote'),
  pieChart: getLucideIcon('PieChart'),
  dollarSign: getLucideIcon('DollarSign'), // 财务/货币相关
  creditCard: getLucideIcon('CreditCard'), // 销售/支付相关
  archive: getLucideIcon('Archive'), // 仓库数据/归档
  boxes: getLucideIcon('Boxes'), // 多个盒子（仓库存储）
  project: getLucideIcon('FolderKanban'), // PM 项目管理
  'safety-certificate': getLucideIcon('ShieldCheck'), // QMS 质量认证（使用已有的 ShieldCheck）
  apartment: getLucideIcon('Building2'), // SCM 供应链（使用已有的 Building2）
  handshake: getLucideIcon('Handshake'), // 客户供应商（客户+供应商/合作）
  shopping: getLucideIcon('ShoppingCart'), // SRM 供应商关系（使用已有的 ShoppingCart）
  car: getLucideIcon('Car'), // TMS 运输管理
  
  // 兼容性映射（支持多种命名方式）
  'bar-chart': getLucideIcon('BarChart3'),
  'line-chart': getLucideIcon('LineChart'),
  'pie-chart': getLucideIcon('PieChart'),
  'trending-down': getLucideIcon('TrendingUp'), // 使用 TrendingUp 替代 TrendingDown（Lucide 没有 TrendingDown）

  // 好力 GO manifest Lucide PascalCase → camelCase（侧栏/快捷入口解析）
  alertOctagon: getLucideIcon('AlertOctagon'),
  barChart3: getLucideIcon('BarChart3'),
  barChartBig: getLucideIcon('BarChartBig'),
  bellElectric: getLucideIcon('BellElectric'),
  bookMarked: getLucideIcon('BookMarked'),
  building2: getLucideIcon('Building2'),
  calendarClock: getLucideIcon('CalendarClock'),
  calendarDays: getLucideIcon('CalendarDays'),
  chartNoAxesCombined: getLucideIcon('ChartNoAxesCombined'),
  circleCheckBig: getLucideIcon('CircleCheckBig'),
  clipboardPenLine: getLucideIcon('ClipboardPenLine'),
  filePenLine: getLucideIcon('FilePenLine'),
  filePlus2: getLucideIcon('FilePlus2'),
  fileStack: getLucideIcon('FileStack'),
  flaskConical: getLucideIcon('FlaskConical'),
  hardDriveUpload: getLucideIcon('HardDriveUpload'),
  layers2: getLucideIcon('Layers2'),
  lineChart: getLucideIcon('LineChart'),
  listChecks: getLucideIcon('ListChecks'),
  messageSquareWarning: getLucideIcon('MessageSquareWarning'),
  notebookText: getLucideIcon('NotebookText'),
  packageMinus: getLucideIcon('PackageMinus'),
  packagePlus: getLucideIcon('PackagePlus'),
  pauseOctagon: getLucideIcon('PauseOctagon'),
  scrollText: getLucideIcon('ScrollText'),
  shapes: getLucideIcon('Shapes'),
  shieldCheck: getLucideIcon('ShieldCheck'),
  slidersHorizontal: getLucideIcon('SlidersHorizontal'),
  tv: getLucideIcon('Tv'),
  waypoints: getLucideIcon('Waypoints'),
} as const;

/**
 * 获取制造业图标组件（仅 ManufacturingIcons 预置键；未登记即抛错，禁止 Factory/DynamicIcon 兜底）
 */
export function getManufacturingIcon(
  iconName: string,
  props?: React.ComponentProps<any>
): React.ComponentType<any> {
  const IconComponent = ManufacturingIcons[iconName as keyof typeof ManufacturingIcons];
  if (!IconComponent) {
    throw new Error(
      `[getManufacturingIcon] "${iconName}" 未登记 ManufacturingIcons。请改 manifest / 调用方为预置键。`,
    );
  }
  return (iconProps: any) => React.createElement(IconComponent, { ...props, ...iconProps });
}

/**
 * 制造业图标类型
 */
export type ManufacturingIconName = keyof typeof ManufacturingIcons;

/**
 * 常用制造业场景图标映射
 */
export const ManufacturingIconMap = {
  // 生产管理
  production: ManufacturingIcons.production,
  productionLine: ManufacturingIcons.productionLine,
  assembly: ManufacturingIcons.assembly,
  
  // 设备管理
  machine: ManufacturingIcons.machine,
  equipment: ManufacturingIcons.equipment,
  maintenance: ManufacturingIcons.maintenance,
  
  // 仓储管理
  warehouse: ManufacturingIcons.warehouse,
  inventory: ManufacturingIcons.inventory,
  storage: ManufacturingIcons.storage,
  
  // 物流配送
  shipping: ManufacturingIcons.shipping,
  truck: ManufacturingIcons.truck,
  delivery: ManufacturingIcons.delivery,
  
  // 质量管理
  quality: ManufacturingIcons.quality,
  inspection: ManufacturingIcons.inspection,
  checklist: ManufacturingIcons.checklist,
  
  // 订单管理
  order: ManufacturingIcons.order,
  receipt: ManufacturingIcons.receipt,
  invoice: ManufacturingIcons.invoice,
} as const;
