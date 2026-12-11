import { defQueryRisksRequest } from '@/pages/risks/YakitRiskTable/constants'
import { apiQueryRisks } from '@/pages/risks/YakitRiskTable/utils'
import type { QueryRisksResponse } from '@/pages/risks/YakitRiskTable/YakitRiskTableType'

export const queryRiskPreviews = (runtimeIds: string[], limit: number): Promise<QueryRisksResponse> =>
  apiQueryRisks({
    ...defQueryRisksRequest,
    Pagination: { ...defQueryRisksRequest.Pagination, Page: 1, Limit: limit },
    RuntimeIds: runtimeIds,
  })
