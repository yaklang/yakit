import type { ReactNode } from 'react'
import { WebFuzzerPrimaryOutlineColorful } from '@yakit-libs/yakit-ui-icons/colorful'
import {
  BookOpenTextOutlined,
  BugOutlined,
  CVEOutlined,
  FingerPrintOutlined,
  GitMergeOutlined,
  GlobeAltOutlined,
  PuzzleOutlined,
  ScrollTextOutlined,
  TableOutlined,
  Wrench2Outlined,
  LogoOutlined,
  MemoryLibraryOutlined,
  StoreOutlined,
  PortOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitRoute } from '@/enums/yakitRoute'

export const firstTabRouteIcons: Partial<Record<YakitRoute, ReactNode>> = {
  [YakitRoute.AI_Agent]: <LogoOutlined size={16} color="currentColor" />,
  [YakitRoute.AI_REPOSITORY]: <BookOpenTextOutlined size={16} color="currentColor" />,
  [YakitRoute.AI_Memory]: <MemoryLibraryOutlined size={16} color="currentColor" />,
  [YakitRoute.AI_Tool]: <Wrench2Outlined size={16} color="currentColor" />,
  [YakitRoute.AI_Forge]: <PuzzleOutlined size={16} color="currentColor" />,
  [YakitRoute.AI_Worktrees]: <GitMergeOutlined size={16} color="currentColor" />,
  [YakitRoute.Plugin_Hub]: <StoreOutlined size={16} color="currentColor" />,
  [YakitRoute.DB_HTTPHistory]: <TableOutlined size={16} color="currentColor" />,
  [YakitRoute.HTTPFuzzer]: <WebFuzzerPrimaryOutlineColorful size={16} />,
  [YakitRoute.DB_Report]: <ScrollTextOutlined size={16} color="currentColor" />,
  [YakitRoute.DB_Risk]: <BugOutlined size={16} color="currentColor" />,
  [YakitRoute.DB_Ports]: <PortOutlined size={16} color="currentColor" />,
  [YakitRoute.DB_Domain]: <GlobeAltOutlined size={16} color="currentColor" />,
  [YakitRoute.FingerprintManage]: <FingerPrintOutlined size={16} color="currentColor" />,
  [YakitRoute.DB_CVE]: <CVEOutlined size={16} color="currentColor" />,
}
