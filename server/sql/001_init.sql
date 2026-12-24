-- M10 · CRMAI 初始化 DDL（SQLite 方言，幂等可重跑）
-- 约定：金额一律以「分」存 INTEGER；日期 TEXT ISO('YYYY-MM-DD')；时间戳 TEXT('YYYY-MM-DD HH:MM:SS')
PRAGMA foreign_keys = ON;

-- ========== 平台底座 ==========
CREATE TABLE IF NOT EXISTS sys_team (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_role (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('ALL','TEAM','SELF'))
);

CREATE TABLE IF NOT EXISTS sys_user (
  id INTEGER PRIMARY KEY,
  account TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL REFERENCES sys_role(code),
  team_id INTEGER REFERENCES sys_team(id),
  active INTEGER NOT NULL DEFAULT 1,
  pwd_hash TEXT,
  must_change INTEGER NOT NULL DEFAULT 0,
  row_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_user_team ON sys_user(team_id, role);

CREATE TABLE IF NOT EXISTS sys_param (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_by TEXT
);

-- ========== 数据字典与阶段配置（PRD 4.5 / DEMO 扩展） ==========
CREATE TABLE IF NOT EXISTS dict_type (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS dict_item (
  id INTEGER PRIMARY KEY,
  type_key TEXT NOT NULL REFERENCES dict_type(key) ON DELETE CASCADE,
  value TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  UNIQUE (type_key, value)
);

CREATE TABLE IF NOT EXISTS opp_stage (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  seq INTEGER NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#9BA0A8',
  terminal INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS product_line (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  unit TEXT NOT NULL,
  ref_price_fen INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS custom_field (
  id INTEGER PRIMARY KEY,
  obj_type TEXT NOT NULL,
  field_name TEXT NOT NULL,
  field_label TEXT NOT NULL,
  field_type TEXT NOT NULL CHECK (field_type IN ('text','number','date','select','bool')),
  dict_key TEXT,
  required INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  seq INTEGER NOT NULL DEFAULT 0,
  UNIQUE (obj_type, field_name)
);

-- ========== 客户域 ==========
CREATE TABLE IF NOT EXISTS customer (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  industry TEXT,
  size TEXT,
  source TEXT,
  website TEXT,
  address TEXT,
  owner_id INTEGER REFERENCES sys_user(id),
  team_id INTEGER REFERENCES sys_team(id),
  status TEXT NOT NULL DEFAULT '跟进中',
  from_lead_id INTEGER,
  row_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_cust_name ON customer(name);
CREATE INDEX IF NOT EXISTS ix_cust_owner ON customer(owner_id);
CREATE INDEX IF NOT EXISTS ix_cust_team_status ON customer(team_id, status);

CREATE TABLE IF NOT EXISTS contact (
  id INTEGER PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customer(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  title TEXT,
  phone TEXT,
  email TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  UNIQUE (customer_id, phone)
);
CREATE INDEX IF NOT EXISTS ix_contact_cust_primary ON contact(customer_id, is_primary);

-- ========== 线索域 ==========
CREATE TABLE IF NOT EXISTS lead (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_name TEXT,
  phone TEXT NOT NULL UNIQUE,
  source TEXT,
  industry TEXT,
  size TEXT,
  status TEXT NOT NULL DEFAULT '待跟进',
  owner_id INTEGER REFERENCES sys_user(id),
  team_id INTEGER REFERENCES sys_team(id),
  next_follow_date TEXT,
  last_follow_at TEXT,
  protect_until TEXT,
  pool_reason TEXT,
  pool_in_at TEXT,
  intro TEXT,
  converted_customer_id INTEGER REFERENCES customer(id),
  row_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_lead_owner_status ON lead(owner_id, status);
CREATE INDEX IF NOT EXISTS ix_lead_pool_in ON lead(pool_in_at);

CREATE TABLE IF NOT EXISTS pool_flow (
  id INTEGER PRIMARY KEY,
  lead_id INTEGER NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('掉入','认领','退回','回收','分配','转化')),
  from_owner_id INTEGER REFERENCES sys_user(id),
  to_owner_id INTEGER REFERENCES sys_user(id),
  reason TEXT,
  batch_no TEXT,
  acted_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  operator_id INTEGER REFERENCES sys_user(id)
);
CREATE INDEX IF NOT EXISTS ix_poolflow_lead ON pool_flow(lead_id, acted_at);
CREATE INDEX IF NOT EXISTS ix_poolflow_batch ON pool_flow(batch_no);

-- ========== 商机域 ==========
CREATE TABLE IF NOT EXISTS opportunity (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customer(id),
  stage TEXT NOT NULL,
  amount_fen INTEGER NOT NULL DEFAULT 0,
  win_amount_fen INTEGER,
  expect_close_date TEXT,
  product_line TEXT,
  owner_id INTEGER REFERENCES sys_user(id),
  team_id INTEGER REFERENCES sys_team(id),
  status TEXT NOT NULL DEFAULT '进行中',
  loss_reason TEXT,
  loss_reclaim_lead INTEGER NOT NULL DEFAULT 0,
  discount_pct REAL,
  over_authority INTEGER NOT NULL DEFAULT 0,
  stage_since TEXT NOT NULL DEFAULT (date('now','localtime')),
  next_follow_date TEXT,
  last_follow_at TEXT,
  row_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_opp_stage_owner ON opportunity(stage, owner_id);
CREATE INDEX IF NOT EXISTS ix_opp_customer ON opportunity(customer_id);
CREATE INDEX IF NOT EXISTS ix_opp_close ON opportunity(expect_close_date);

CREATE TABLE IF NOT EXISTS stage_log (
  id INTEGER PRIMARY KEY,
  opportunity_id INTEGER NOT NULL REFERENCES opportunity(id) ON DELETE CASCADE,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  operator_id INTEGER REFERENCES sys_user(id),
  note TEXT,
  changed_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_stagelog_opp ON stage_log(opportunity_id, changed_at);

-- ========== 跟进与待办（跨对象） ==========
CREATE TABLE IF NOT EXISTS follow_up (
  id INTEGER PRIMARY KEY,
  obj_type TEXT NOT NULL CHECK (obj_type IN ('lead','customer','opportunity','contract')),
  obj_id INTEGER NOT NULL,
  way TEXT NOT NULL,
  content TEXT NOT NULL,
  next_date TEXT,
  operator_id INTEGER REFERENCES sys_user(id),
  follow_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_follow_obj ON follow_up(obj_type, obj_id, follow_at);

CREATE TABLE IF NOT EXISTS todo (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  meta TEXT,
  obj_type TEXT,
  obj_id INTEGER,
  owner_id INTEGER REFERENCES sys_user(id),
  due_at TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_todo_owner_done ON todo(owner_id, done);

-- ========== 合同订单域（P2 建表，P1 空表可用） ==========
CREATE TABLE IF NOT EXISTS contract (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  opportunity_id INTEGER REFERENCES opportunity(id),
  customer_id INTEGER NOT NULL REFERENCES customer(id),
  project_name TEXT NOT NULL,
  amount_fen INTEGER NOT NULL DEFAULT 0,
  sign_date TEXT,
  deadline TEXT,
  status TEXT NOT NULL DEFAULT '待签署',
  owner_id INTEGER REFERENCES sys_user(id),
  team_id INTEGER REFERENCES sys_team(id),
  row_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_contract_cust_status ON contract(customer_id, status);
CREATE INDEX IF NOT EXISTS ix_contract_deadline ON contract(deadline);

CREATE TABLE IF NOT EXISTS sales_order (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  contract_id INTEGER NOT NULL REFERENCES contract(id),
  customer_id INTEGER NOT NULL REFERENCES customer(id),
  amount_fen INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT '待发货',
  owner_id INTEGER REFERENCES sys_user(id),
  row_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_so_contract_status ON sales_order(contract_id, status);

CREATE TABLE IF NOT EXISTS order_line (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES sales_order(id) ON DELETE CASCADE,
  product TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  unit_price_fen INTEGER NOT NULL DEFAULT 0,
  amount_fen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ix_orderline_order ON order_line(order_id);

CREATE TABLE IF NOT EXISTS shipment (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  so_code TEXT NOT NULL,
  order_id INTEGER REFERENCES sales_order(id),
  qty INTEGER NOT NULL DEFAULT 0,
  logistics TEXT,
  tracking_no TEXT,
  status TEXT NOT NULL DEFAULT '已发货',
  signed_at TEXT,
  operator_id INTEGER REFERENCES sys_user(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_shipment_order ON shipment(so_code);

CREATE TABLE IF NOT EXISTS shipment_line (
  id INTEGER PRIMARY KEY,
  shipment_code TEXT NOT NULL,
  product TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payment_plan (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  contract_id INTEGER NOT NULL REFERENCES contract(id),
  period_name TEXT NOT NULL,
  plan_amount_fen INTEGER NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '未回款',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_plan_contract_status ON payment_plan(contract_id, status);
CREATE INDEX IF NOT EXISTS ix_plan_due_status ON payment_plan(due_date, status);

CREATE TABLE IF NOT EXISTS payment_record (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  plan_id INTEGER NOT NULL REFERENCES payment_plan(id),
  paid_amount_fen INTEGER NOT NULL DEFAULT 0,
  paid_date TEXT NOT NULL,
  method TEXT,
  operator_id INTEGER REFERENCES sys_user(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_record_plan ON payment_record(plan_id);

-- ========== 审批（P1 只写不处理） ==========
CREATE TABLE IF NOT EXISTS approval (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  obj_type TEXT NOT NULL,
  obj_id INTEGER NOT NULL,
  payload TEXT,
  status TEXT NOT NULL DEFAULT '待审批',
  submitter_id INTEGER REFERENCES sys_user(id),
  actor_id INTEGER REFERENCES sys_user(id),
  submitted_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  acted_at TEXT
);

-- ========== 批次与审计 ==========
CREATE TABLE IF NOT EXISTS batch_run (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('导入','回收','对账')),
  total INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  detail TEXT,
  operator_id INTEGER REFERENCES sys_user(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  actor_id INTEGER,
  actor_name TEXT,
  obj_type TEXT NOT NULL,
  obj_id TEXT,
  action TEXT NOT NULL,
  before_value TEXT,
  after_value TEXT,
  ip TEXT,
  acted_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS ix_audit_obj ON audit_log(obj_type, obj_id, acted_at);

CREATE TRIGGER IF NOT EXISTS trg_audit_no_update BEFORE UPDATE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete BEFORE DELETE ON audit_log
BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- ========== 取号 ==========
CREATE TABLE IF NOT EXISTS code_seq (
  key TEXT PRIMARY KEY,
  seq INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
