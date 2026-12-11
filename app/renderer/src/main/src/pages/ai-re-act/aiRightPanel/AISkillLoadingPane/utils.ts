import { AISkillLoadStateEnum } from '@/pages/ai-re-act/hooks/grpcApi'
import type { GetSkillListParams } from './type'

/** 角标与列表对齐：后端 total 缺失或为 0、但 skills 已有条目时，按实际条数计 */
export const countSkillGroup = (group?: { total?: number; skills?: readonly unknown[] }) => {
  const listed = group?.skills?.length ?? 0
  const total = typeof group?.total === 'number' && Number.isFinite(group.total) ? group.total : 0
  return Math.max(total, listed)
}

/** 筛选已加载技能，支持关键词搜索和 Token 排序 */
export const getSkillList = ({ skills, keyword = '', sortOrder }: GetSkillListParams) => {
  const query = keyword.trim().toLowerCase()
  const list = skills.filter(
    (skill) =>
      skill.skill_load_state === AISkillLoadStateEnum.Loaded &&
      (!query || skill.name.toLowerCase().includes(query) || skill.description.toLowerCase().includes(query)),
  )
  if (sortOrder) {
    list.sort((a, b) => ((a.token_count ?? 0) - (b.token_count ?? 0)) * (sortOrder === 'asc' ? 1 : -1))
  }
  return list
}
