-- M10 · CRMAI 全文检索（FTS5 external-content 影子表）
-- 分词器取 trigram：SQLite 3.34+ 内置，对中文按三元组切分，支持子串匹配；
-- 代价是查询串长度必须 >= 3，因此搜索接口对 1-2 字关键词回退 LIKE（见 server/routers/meta.py）

CREATE VIRTUAL TABLE IF NOT EXISTS lead_fts USING fts5(
  name, contact_name, phone, intro,
  content='lead', content_rowid='id', tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS customer_fts USING fts5(
  name, website, address,
  content='customer', content_rowid='id', tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS follow_fts USING fts5(
  content,
  content='follow_up', content_rowid='id', tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS trg_lead_fts_ai AFTER INSERT ON lead BEGIN
  INSERT INTO lead_fts(rowid,name,contact_name,phone,intro) VALUES (new.id,new.name,new.contact_name,new.phone,coalesce(new.intro,''));
END;
CREATE TRIGGER IF NOT EXISTS trg_lead_fts_ad AFTER DELETE ON lead BEGIN
  INSERT INTO lead_fts(lead_fts,rowid,name,contact_name,phone,intro) VALUES ('delete',old.id,old.name,old.contact_name,old.phone,coalesce(old.intro,''));
END;
CREATE TRIGGER IF NOT EXISTS trg_lead_fts_au AFTER UPDATE OF name,contact_name,phone,intro ON lead BEGIN
  INSERT INTO lead_fts(lead_fts,rowid,name,contact_name,phone,intro) VALUES ('delete',old.id,old.name,old.contact_name,old.phone,coalesce(old.intro,''));
  INSERT INTO lead_fts(rowid,name,contact_name,phone,intro) VALUES (new.id,new.name,new.contact_name,new.phone,coalesce(new.intro,''));
END;

CREATE TRIGGER IF NOT EXISTS trg_cust_fts_ai AFTER INSERT ON customer BEGIN
  INSERT INTO customer_fts(rowid,name,website,address) VALUES (new.id,new.name,coalesce(new.website,''),coalesce(new.address,''));
END;
CREATE TRIGGER IF NOT EXISTS trg_cust_fts_ad AFTER DELETE ON customer BEGIN
  INSERT INTO customer_fts(customer_fts,rowid,name,website,address) VALUES ('delete',old.id,old.name,coalesce(old.website,''),coalesce(old.address,''));
END;
CREATE TRIGGER IF NOT EXISTS trg_cust_fts_au AFTER UPDATE OF name,website,address ON customer BEGIN
  INSERT INTO customer_fts(customer_fts,rowid,name,website,address) VALUES ('delete',old.id,old.name,coalesce(old.website,''),coalesce(old.address,''));
  INSERT INTO customer_fts(rowid,name,website,address) VALUES (new.id,new.name,coalesce(new.website,''),coalesce(new.address,''));
END;

CREATE TRIGGER IF NOT EXISTS trg_follow_fts_ai AFTER INSERT ON follow_up BEGIN
  INSERT INTO follow_fts(rowid,content) VALUES (new.id,new.content);
END;
CREATE TRIGGER IF NOT EXISTS trg_follow_fts_ad AFTER DELETE ON follow_up BEGIN
  INSERT INTO follow_fts(follow_fts,rowid,content) VALUES ('delete',old.id,old.content);
END;
CREATE TRIGGER IF NOT EXISTS trg_follow_fts_au AFTER UPDATE OF content ON follow_up BEGIN
  INSERT INTO follow_fts(follow_fts,rowid,content) VALUES ('delete',old.id,old.content);
  INSERT INTO follow_fts(rowid,content) VALUES (new.id,new.content);
END;
