-- 0015_registration_team_unique.sql
-- 同一赛事同一队伍仅允许一条未完结（pending/approved）报名：
-- 服务端事务 + 部分唯一索引双保险，拒绝重复报名并关闭并发窗口。
-- 不删除任何历史数据；rejected 记录不受约束，可反复重新申请。
CREATE UNIQUE INDEX IF NOT EXISTS "registrations_tournament_team_active_unique"
  ON "registrations" ("tournament_id", "team_id")
  WHERE ("status" = 'pending' OR "status" = 'approved');