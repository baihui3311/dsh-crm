-- 模型推理强度：界面「推理等级」写这里，服务端映射成 temperature
INSERT OR IGNORE INTO sys_param(key,value,updated_by) VALUES ('ai_temperature','medium','system');
