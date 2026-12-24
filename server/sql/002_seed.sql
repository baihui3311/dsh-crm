-- M10 · CRMAI 种子数据（幂等：INSERT OR IGNORE）
-- 口令不在本文件内，由 tools/init_db.py 随机生成并一次性打印

INSERT OR IGNORE INTO sys_role(code,name,scope) VALUES
 ('admin','管理员','ALL'),('manager','销售经理','TEAM'),('rep','销售专员','SELF');

INSERT OR IGNORE INTO sys_team(id,name,region) VALUES
 (1,'华东一组','华东'),(2,'华东二组','华东'),(3,'华北一组','华北'),(4,'华南一组','华南');

INSERT OR IGNORE INTO sys_user(id,account,name,role,team_id) VALUES
 (1,'demo','Demo','admin',1);

INSERT OR IGNORE INTO opp_stage(id,name,seq,color,terminal) VALUES
 (1,'初步接触',1,'#9BA0A8',0),
 (2,'需求确认',2,'#3387DE',0),
 (3,'方案报价',3,'#A651F0',0),
 (4,'谈判审核',4,'#0070D6',0),
 (5,'已赢单',5,'#1E8A4F',1),
 (6,'已输单',6,'#C4320A',1);

INSERT OR IGNORE INTO dict_type(key,label) VALUES
 ('src','线索来源'),('ind','所属行业'),('size','企业规模'),
 ('fway','跟进方式'),('logi','发货方式'),('payw','回款方式');

INSERT OR IGNORE INTO dict_item(type_key,value,seq) VALUES
 ('src','展会',1),('src','官网留资',2),('src','电话营销',3),('src','客户转介',4),('src','内容营销',5),('src','渠道合作',6),
 ('ind','装备制造',1),('ind','汽车零部件',2),('ind','电子半导体',3),('ind','医药食品',4),('ind','物流仓储',5),('ind','软件信息',6),
 ('size','<100人',1),('size','100-499人',2),('size','500-999人',3),('size','1000人以上',4),
 ('fway','电话',1),('fway','微信',2),('fway','邮件',3),('fway','拜访',4),('fway','视频会议',5),
 ('logi','厂商直发',1),('logi','第三方物流',2),('logi','自提',3),('logi','线上交付',4),
 ('payw','银行转账',1),('payw','承兑汇票',2),('payw','线上支付',3),('payw','现金',4);

INSERT OR IGNORE INTO product_line(id,name,unit,ref_price_fen,seq) VALUES
 (1,'MES','套',80000000,1),(2,'TMS','套',60000000,2),(3,'WMS','套',50000000,3),
 (4,'QMS','套',45000000,4),(5,'CRM SaaS','席位',360000,5),(6,'数据中台','套',120000000,6),
 (7,'AI 客服','年',24000000,7),(8,'BI','套',30000000,8),
 (9,'集成服务','人天',300000,9),(10,'实施服务','人天',260000,10),(11,'运维服务','年',15000000,11);

-- PRD 7.3 公海参数与 6.3 折扣阈值，均可在系统设置调整
INSERT OR IGNORE INTO sys_param(key,value,updated_by) VALUES
 ('recycle_days','14','system'),
 ('protect_days','7','system'),
 ('claim_quota','20','system'),
 ('discount_threshold','15','system'),
 ('recycle_scan_cron','02:00','system'),
 ('overdue_scan_cron','09:00','system');
