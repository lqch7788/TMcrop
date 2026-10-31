/**
 * 负责人下拉数据源 Hook
 * 2026-10-31 P0 修复：从 useUserStore 的活动用户派生（此前硬编码武侠人物，
 * 违反员工身份契约——人员必须来自真实用户数据）
 */
import { useEffect } from 'react';
import { useUserStore } from '../../../stores';

export function useResponsiblePersons(): string[] {
  const users = useUserStore((s) => s.users);
  const loadUsers = useUserStore((s) => s.loadUsers);

  useEffect(() => {
    loadUsers(); // loadUsers 自带 5 分钟缓存 + 防重入
  }, [loadUsers]);

  return users
    .filter((u) => u.status === 'active' && u.username)
    .map((u) => u.username)
    .filter((name): name is string => typeof name === 'string');
}
