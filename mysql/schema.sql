-- FlowPilot AI — Self-Hosted MySQL 8+ Schema
-- Import directly with:
--   mysql -u "$MYSQL_USER" -p "$MYSQL_DATABASE" < mysql/schema.sql
--
-- No credentials are stored in this file. Configure connection details in your local .env file.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS departments (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  sla_hours INT NOT NULL DEFAULT 48,
  budget DOUBLE NOT NULL DEFAULT 0,
  spent DOUBLE NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(128) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT,
  full_name VARCHAR(200) NOT NULL,
  department_id VARCHAR(64) NOT NULL,
  phone VARCHAR(64),
  title VARCHAR(160),
  auth_provider VARCHAR(32) NOT NULL DEFAULT 'local',
  google_uid VARCHAR(128),
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  terms_accepted_at VARCHAR(40),
  last_login_at VARCHAR(40),
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_users_department (department_id),
  INDEX idx_users_active (is_active),
  CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
  user_id VARCHAR(128) NOT NULL,
  role_id VARCHAR(64) NOT NULL,
  assigned_by VARCHAR(128),
  assigned_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (user_id, role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  is_demo_session TINYINT(1) NOT NULL DEFAULT 0,
  remember_me TINYINT(1) NOT NULL DEFAULT 0,
  expires_at VARCHAR(40) NOT NULL,
  revoked_at VARCHAR(40),
  user_agent TEXT,
  ip_address VARCHAR(64),
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_sessions_user_id (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at VARCHAR(40) NOT NULL,
  used_at VARCHAR(40),
  created_at VARCHAR(40) NOT NULL,
  CONSTRAINT fk_reset_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_invitations (
  id VARCHAR(128) PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  full_name VARCHAR(200) NOT NULL,
  department_id VARCHAR(64) NOT NULL,
  role_code VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  invited_by VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  expires_at VARCHAR(40) NOT NULL,
  accepted_at VARCHAR(40),
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_invitations_email (email),
  CONSTRAINT fk_invitations_dept FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_invitations_role FOREIGN KEY (role_code) REFERENCES roles(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(128) PRIMARY KEY,
  actor_user_id VARCHAR(128),
  actor_email VARCHAR(255),
  actor_role VARCHAR(64),
  target_user_id VARCHAR(128),
  target_email VARCHAR(255),
  action VARCHAR(120) NOT NULL,
  details_json LONGTEXT,
  ip_address VARCHAR(64),
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_audit_logs_created (created_at),
  INDEX idx_audit_logs_target (target_user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_requests (
  id VARCHAR(128) PRIMARY KEY,
  request_number VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  request_type VARCHAR(64) NOT NULL,
  department_id VARCHAR(64) NOT NULL,
  department_name VARCHAR(160) NOT NULL,
  requester_uid VARCHAR(128) NOT NULL,
  requester_name VARCHAR(200) NOT NULL,
  priority VARCHAR(32) NOT NULL,
  status VARCHAR(48) NOT NULL,
  estimated_cost DOUBLE NOT NULL DEFAULT 0,
  currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  quantity INT NOT NULL DEFAULT 1,
  item_specs TEXT NOT NULL,
  required_date VARCHAR(40),
  sla_deadline VARCHAR(40),
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_requests_status (status),
  INDEX idx_wf_requests_dept (department_id),
  INDEX idx_wf_requests_requester (requester_uid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_workflows (
  id VARCHAR(128) PRIMARY KEY,
  workflow_number VARCHAR(64) NOT NULL UNIQUE,
  request_id VARCHAR(128) NOT NULL,
  request_number VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  department_id VARCHAR(64) NOT NULL,
  owner_uid VARCHAR(128) NOT NULL,
  status VARCHAR(48) NOT NULL,
  current_stage VARCHAR(200) NOT NULL,
  sla_deadline VARCHAR(40),
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_workflows_status (status),
  CONSTRAINT fk_wf_workflows_request FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_tasks (
  id VARCHAR(128) PRIMARY KEY,
  workflow_id VARCHAR(128) NOT NULL,
  request_id VARCHAR(128) NOT NULL,
  task_key VARCHAR(120) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  task_type VARCHAR(48) NOT NULL,
  department_id VARCHAR(64) NOT NULL,
  assigned_role VARCHAR(64) NOT NULL,
  assignee_uid VARCHAR(128),
  assignee_name VARCHAR(200) NOT NULL,
  dependencies_json LONGTEXT NOT NULL,
  status VARCHAR(48) NOT NULL,
  expected_hours DOUBLE NOT NULL DEFAULT 4,
  actual_hours DOUBLE,
  started_at VARCHAR(40),
  expected_completion_at VARCHAR(40),
  actual_completion_at VARCHAR(40),
  sla_deadline VARCHAR(40),
  policy_refs_json LONGTEXT NOT NULL,
  execution_result TEXT,
  stage_order INT NOT NULL,
  pos_x DOUBLE NOT NULL,
  pos_y DOUBLE NOT NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  UNIQUE KEY uq_wf_tasks_wf_key (workflow_id, task_key),
  INDEX idx_wf_tasks_workflow (workflow_id, stage_order),
  CONSTRAINT fk_wf_tasks_workflow FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE,
  CONSTRAINT fk_wf_tasks_request FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_approvals (
  id VARCHAR(128) PRIMARY KEY,
  workflow_id VARCHAR(128) NOT NULL,
  task_id VARCHAR(128) NOT NULL,
  request_id VARCHAR(128) NOT NULL,
  required_role VARCHAR(64) NOT NULL,
  stage_name VARCHAR(255) NOT NULL,
  stage_order INT NOT NULL,
  status VARCHAR(48) NOT NULL,
  approver_uid VARCHAR(128),
  approver_name VARCHAR(200),
  approver_role VARCHAR(64),
  decision_comment TEXT,
  decided_at VARCHAR(40),
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_approvals_task (task_id),
  CONSTRAINT fk_wf_approvals_workflow FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE,
  CONSTRAINT fk_wf_approvals_task FOREIGN KEY (task_id) REFERENCES wf_tasks(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_approval_history (
  id VARCHAR(128) PRIMARY KEY,
  approval_id VARCHAR(128) NOT NULL,
  task_id VARCHAR(128) NOT NULL,
  workflow_id VARCHAR(128) NOT NULL,
  actor_uid VARCHAR(128) NOT NULL,
  actor_name VARCHAR(200) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  action VARCHAR(80) NOT NULL,
  comment TEXT,
  previous_status VARCHAR(48),
  new_status VARCHAR(48) NOT NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  CONSTRAINT fk_wf_approval_hist_apr FOREIGN KEY (approval_id) REFERENCES wf_approvals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_policy_evaluations (
  id VARCHAR(128) PRIMARY KEY,
  request_id VARCHAR(128) NOT NULL,
  policy_id VARCHAR(128) NOT NULL,
  policy_code VARCHAR(64) NOT NULL,
  policy_title VARCHAR(255) NOT NULL,
  result VARCHAR(32) NOT NULL,
  reason TEXT NOT NULL,
  evidence TEXT NOT NULL,
  evaluated_by VARCHAR(200) NOT NULL,
  evaluated_by_uid VARCHAR(128) NOT NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_policy_req (request_id),
  CONSTRAINT fk_wf_policy_eval_req FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_quotations (
  id VARCHAR(128) PRIMARY KEY,
  request_id VARCHAR(128) NOT NULL,
  vendor_id VARCHAR(128) NOT NULL,
  vendor_code VARCHAR(64) NOT NULL,
  vendor_name VARCHAR(200) NOT NULL,
  vendor_verification_status VARCHAR(32) NOT NULL,
  vendor_rating DOUBLE NOT NULL DEFAULT 4.5,
  item_summary TEXT NOT NULL,
  amount DOUBLE NOT NULL,
  currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  delivery_days INT NOT NULL DEFAULT 7,
  warranty_months INT NOT NULL DEFAULT 12,
  selected TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(48) NOT NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  submitted_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_quotes_req (request_id),
  CONSTRAINT fk_wf_quotes_req FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_purchase_orders (
  id VARCHAR(128) PRIMARY KEY,
  po_number VARCHAR(64) NOT NULL UNIQUE,
  request_id VARCHAR(128) NOT NULL,
  workflow_id VARCHAR(128) NOT NULL,
  vendor_id VARCHAR(128) NOT NULL,
  vendor_name VARCHAR(200) NOT NULL,
  total_amount DOUBLE NOT NULL,
  currency VARCHAR(12) NOT NULL DEFAULT 'INR',
  items_summary TEXT NOT NULL,
  approved_by_summary TEXT NOT NULL,
  status VARCHAR(48) NOT NULL,
  issued_by_uid VARCHAR(128) NOT NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  issued_at VARCHAR(40) NOT NULL,
  CONSTRAINT fk_wf_po_request FOREIGN KEY (request_id) REFERENCES wf_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_wf_po_workflow FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_execution_logs (
  id VARCHAR(128) PRIMARY KEY,
  request_id VARCHAR(128) NOT NULL,
  workflow_id VARCHAR(128) NOT NULL,
  task_id VARCHAR(128),
  event_type VARCHAR(80) NOT NULL,
  actor_uid VARCHAR(128) NOT NULL,
  actor_name VARCHAR(200) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  department_id VARCHAR(64),
  description TEXT NOT NULL,
  previous_state VARCHAR(64),
  new_state VARCHAR(64),
  policy_ref VARCHAR(64),
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_logs_wf (workflow_id, created_at),
  CONSTRAINT fk_wf_logs_workflow FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_policies (
  id VARCHAR(128) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  version INT NOT NULL DEFAULT 1,
  category VARCHAR(120) NOT NULL DEFAULT 'Governance',
  rule_type VARCHAR(64) NOT NULL DEFAULT 'custom',
  description TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  threshold_min DOUBLE,
  threshold_max DOUBLE,
  required_roles_json LONGTEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  active TINYINT(1) NOT NULL DEFAULT 1,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_vendors (
  id VARCHAR(128) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  registration_status VARCHAR(32) NOT NULL DEFAULT 'registered',
  categories_json LONGTEXT NOT NULL,
  category VARCHAR(120) NOT NULL DEFAULT 'General',
  rating DOUBLE,
  active TINYINT(1) NOT NULL DEFAULT 1,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_workflow_templates (
  id VARCHAR(128) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  request_type VARCHAR(64) NOT NULL DEFAULT 'procurement',
  description TEXT NOT NULL,
  stages_json LONGTEXT NOT NULL,
  stages_count INT NOT NULL DEFAULT 0,
  sla_hours INT NOT NULL DEFAULT 48,
  active TINYINT(1) NOT NULL DEFAULT 1,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_notifications (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  workflow_id VARCHAR(128),
  request_id VARCHAR(128),
  type VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  `read` TINYINT(1) NOT NULL DEFAULT 0,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_wf_notifications_user (user_id, created_at),
  CONSTRAINT fk_wf_notif_workflow FOREIGN KEY (workflow_id) REFERENCES wf_workflows(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wf_demo_seed_runs (
  id VARCHAR(128) PRIMARY KEY,
  dataset_name VARCHAR(160) NOT NULL,
  version VARCHAR(40) NOT NULL,
  action VARCHAR(64) NOT NULL,
  actor_user_id VARCHAR(128),
  summary_json LONGTEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
